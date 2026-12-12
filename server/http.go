package main

import (
	"encoding/json"
	"math/rand/v2"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type server struct {
	mu      sync.Mutex
	rooms   map[string]*room
	league  league
	pending *room
}

func newServer() http.Handler {
	s := &server{rooms: make(map[string]*room)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/league", s.standings)
	mux.HandleFunc("POST /api/league", s.queue)
	mux.HandleFunc("POST /api/rooms", s.create)
	mux.HandleFunc("POST /api/cpu/rooms", s.createCPU)
	mux.HandleFunc("POST /api/rooms/{id}/join", s.join)
	mux.HandleFunc("GET /api/rooms/{id}/ws", s.connect)
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	return mux
}

func (s *server) get(id string) *room {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.rooms[id]
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

var roster = [...]string{"kai", "ren", "oni", "vex", "sol"}

// Fighter IDs only affect appearance. Unlock progress stays on the device.
func fighterIndex(req *http.Request) int {
	id := req.URL.Query().Get("fighter")
	for i, name := range roster {
		if name == id {
			return i
		}
	}
	return 0
}
func (s *server) create(w http.ResponseWriter, req *http.Request) {
	r := newRoom()
	r.players[0].fighter = roster[fighterIndex(req)]
	s.storeRoom(w, r)
}
func (s *server) createCPU(w http.ResponseWriter, req *http.Request) {
	r := newCPURoom()
	i := fighterIndex(req)
	r.players[0].fighter = roster[i]
	r.players[1].fighter = roster[(i+1+rand.IntN(len(roster)-1))%len(roster)]
	s.storeRoom(w, r)
}

func (s *server) storeRoom(w http.ResponseWriter, r *room) {
	s.mu.Lock()
	s.rooms[r.id] = r
	s.mu.Unlock()
	writeJSON(w, http.StatusCreated, map[string]string{"roomId": r.id, "token": r.players[0].token})
}

func (s *server) join(w http.ResponseWriter, req *http.Request) {
	r := s.get(req.PathValue("id"))
	if r == nil {
		http.Error(w, "room not found", http.StatusNotFound)
		return
	}
	token, err := r.joinAs(roster[fighterIndex(req)])
	if err != nil {
		http.Error(w, "room is full", http.StatusConflict)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"roomId": r.id, "token": token})
}

func allowedOrigin(req *http.Request) bool {
	origin := req.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	if u.Host == req.Host {
		return true
	}
	return (u.Host == "localhost:5173" || u.Host == "127.0.0.1:5173") && (req.Host == "localhost:8787" || req.Host == "127.0.0.1:8787")
}

func (s *server) connect(w http.ResponseWriter, req *http.Request) {
	r := s.get(req.PathValue("id"))
	if r == nil {
		http.Error(w, "room not found", http.StatusNotFound)
		return
	}
	if !allowedOrigin(req) {
		http.Error(w, "origin denied", http.StatusForbidden)
		return
	}
	token := req.URL.Query().Get("token")
	r.mu.Lock()
	slot, p := r.playerFor(token)
	if p == nil || p.conn != nil {
		r.mu.Unlock()
		http.Error(w, "invalid or active token", http.StatusUnauthorized)
		return
	}
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	conn, err := upgrader.Upgrade(w, req, nil)
	if err != nil {
		r.mu.Unlock()
		return
	}
	p.conn = conn
	if r.snapshot(0, "").Ready {
		r.started = true
	}
	r.mu.Unlock()
	r.broadcast("connected")
	if slot == 0 {
		done := make(chan struct{})
		defer close(done)
		go r.clock(done)
	}
	var cpuDone chan struct{}
	if r.cpu && slot == 0 {
		cpuDone = make(chan struct{})
		go r.runCPU(cpuDone)
	}
	defer func() {
		if cpuDone != nil {
			close(cpuDone)
		}
		r.mu.Lock()
		if p.conn == conn {
			p.conn = nil
			if r.ranked && r.started {
				r.finish(1-slot, "FORFEIT")
			}
			p.stance = "neutral"
			if r.cpu {
				r.cpuReady = false
			}
		}
		r.mu.Unlock()
		_ = conn.Close()
		r.broadcast("disconnected")
	}()
	conn.SetReadLimit(256)
	for {
		var input struct {
			Type   string `json:"type"`
			Action string `json:"action"`
			Ready  bool   `json:"ready"`
		}
		if err := conn.ReadJSON(&input); err != nil {
			return
		}
		if input.Type == "ready" {
			if r.setCPUReady(slot, input.Ready) {
				r.broadcast("ready")
			}
			continue
		}
		if input.Type != "input" || len(input.Action) > 32 || strings.ContainsAny(input.Action, " \n\r") {
			continue
		}
		if r.apply(slot, input.Action, time.Now()) {
			r.broadcast(input.Action)
		}
	}
}
