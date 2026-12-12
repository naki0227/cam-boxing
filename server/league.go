package main

import (
	"net/http"
	"sort"
	"sync"
	"time"
)

type rating struct {
	Name    string `json:"name"`
	Points  int    `json:"points"`
	Matches int    `json:"matches"`
}

type league struct {
	mu     sync.Mutex
	scores map[string]rating
}

func (l *league) record(r *room, winner int) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for i, p := range r.players {
		score := l.scores[p.id]
		score.Matches++
		if winner >= 0 {
			if i == winner {
				score.Points += 16
			} else {
				score.Points = max(0, score.Points-16)
			}
		}
		l.scores[p.id] = score
	}
}

func (s *server) standings(w http.ResponseWriter, req *http.Request) {
	l := &s.league
	l.mu.Lock()
	rows := []rating{}
	for _, score := range l.scores {
		if score.Matches > 0 {
			rows = append(rows, score)
		}
	}
	var me rating
	if cookie, err := req.Cookie("fighter"); err == nil {
		me = l.scores[cookie.Value]
	}
	l.mu.Unlock()
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Points == rows[j].Points {
			return rows[i].Name < rows[j].Name
		}
		return rows[i].Points > rows[j].Points
	})
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"top": rows[:min(10, len(rows))], "me": me})
}

func (s *server) queue(w http.ResponseWriter, req *http.Request) {
	if !allowedOrigin(req) {
		http.Error(w, "origin denied", 403)
		return
	}
	id := ""
	if c, err := req.Cookie("fighter"); err == nil {
		id = c.Value
	}
	l := &s.league
	l.mu.Lock()
	if l.scores == nil {
		l.scores = map[string]rating{}
	}
	if _, ok := l.scores[id]; !ok {
		id = randomID(24)
		l.scores[id] = rating{Name: "BOX-" + randomID(5), Points: 1000}
		http.SetCookie(w, &http.Cookie{Name: "fighter", Value: id, HttpOnly: true, SameSite: http.SameSiteStrictMode, Path: "/", Secure: req.TLS != nil || req.Header.Get("X-Forwarded-Proto") == "https"})
	}
	l.mu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()
	r := s.pending
	slot := 0
	if r != nil {
		r.mu.Lock()
		if r.players[0].id == id && r.players[0].conn != nil {
			r.mu.Unlock()
			http.Error(w, "already waiting", 409)
			return
		}
		if r.players[0].conn != nil && !r.ended {
			slot = 1
			r.players[1] = &player{fighter: roster[fighterIndex(req)], hp: 100, stamina: 100, token: randomID(24), stance: "neutral", id: id}
			s.pending = nil
		} else if time.Since(r.updated) < 4*time.Second {
			r.mu.Unlock()
			http.Error(w, "retry", 409)
			return
		}
		r.mu.Unlock()
	}
	if slot == 0 {
		r = newRoom()
		r.league = l
		r.ranked = true
		r.players[0].fighter = roster[fighterIndex(req)]
		r.players[0].id = id
		s.rooms[r.id] = r
		s.pending = r
	}
	writeJSON(w, 201, map[string]string{"roomId": r.id, "token": r.players[slot].token})
}
