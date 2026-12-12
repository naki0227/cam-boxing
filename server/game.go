package main

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type player struct {
	token     string
	conn      *websocket.Conn
	writeMu   sync.Mutex
	hp        int
	stance    string
	lastPunch time.Time
	strike    strike
}

type room struct {
	mu       sync.Mutex
	id       string
	players  [2]*player
	cpu      bool
	cpuReady bool
	ended    bool
	updated  time.Time
}

type strike struct {
	Seq  int    `json:"seq"`
	Move string `json:"move"`
	Hit  bool   `json:"hit"`
}
type gameState struct {
	Strikes [2]strike `json:"strikes"`
	Type    string    `json:"type"`
	You     int       `json:"you"`
	HP      [2]int    `json:"hp"`
	Stances [2]string `json:"stances"`
	Ready   bool      `json:"ready"`
	Ended   bool      `json:"ended"`
	Winner  int       `json:"winner"`
	Event   string    `json:"event,omitempty"`
	Mode    string    `json:"mode"`
}

func randomID(size int) string {
	b := make([]byte, size)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func newRoom() *room {
	r := &room{id: randomID(6), updated: time.Now()}
	r.players[0] = &player{token: randomID(24), hp: 100, stance: "neutral"}
	return r
}

func newCPURoom() *room {
	r := newRoom()
	r.cpu = true
	r.players[1] = &player{hp: 100, stance: "neutral"}
	return r
}

func (r *room) join() (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.players[1] != nil {
		return "", errors.New("room is full")
	}
	r.players[1] = &player{token: randomID(24), hp: 100, stance: "neutral"}
	r.updated = time.Now()
	return r.players[1].token, nil
}

func (r *room) playerFor(token string) (int, *player) {
	for i, p := range r.players {
		if p != nil && p.token != "" && p.token == token {
			return i, p
		}
	}
	return -1, nil
}

func (r *room) snapshot(slot int, event string) gameState {
	state := gameState{Type: "state", You: slot, Winner: -1, Event: event, Ended: r.ended}
	state.Mode = "pvp"
	if r.cpu {
		state.Mode = "cpu"
	}
	state.Ready = r.players[0] != nil && r.players[1] != nil && r.players[0].conn != nil && ((!r.cpu && r.players[1].conn != nil) || (r.cpu && r.cpuReady))
	for i, p := range r.players {
		if p != nil {
			state.Strikes[i] = p.strike
			state.HP[i] = p.hp
			state.Stances[i] = p.stance
			if r.ended && p.hp > 0 {
				state.Winner = i
			}
		}
	}
	return state
}

func (r *room) apply(slot int, action string, now time.Time) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.ended || (r.cpu && !r.cpuReady) || slot < 0 || slot > 1 || r.players[slot] == nil || (r.players[slot].conn == nil && !(r.cpu && slot == 1)) {
		return false
	}
	p := r.players[slot]
	other := r.players[1-slot]
	switch action {
	case "neutral", "guard", "duck", "weave_left", "weave_right", "step_left", "step_right":
		p.stance = action
	case "left_punch", "right_punch", "left_hook", "right_hook", "left_upper", "right_upper":
		if other == nil || (other.conn == nil && !(r.cpu && slot == 0)) || now.Sub(p.lastPunch) < 450*time.Millisecond {
			return false
		}
		p.strike = strike{Seq: p.strike.Seq + 1, Move: action}
		p.lastPunch = now
		p.stance = action
		hook := action == "left_hook" || action == "right_hook"
		upper := action == "left_upper" || action == "right_upper"
		lateral := other.stance == "step_left" || other.stance == "step_right" || other.stance == "weave_left" || other.stance == "weave_right"
		if other.stance != "guard" && (other.stance != "duck" || upper) && (!lateral || hook) {
			p.strike.Hit = true
			other.hp -= 10
			if other.hp <= 0 {
				other.hp = 0
				r.ended = true
			}
		}
	default:
		return false
	}
	r.updated = now
	return true
}

func (r *room) setCPUReady(slot int, ready bool) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.cpu || slot != 0 || r.players[0].conn == nil || r.ended {
		return false
	}
	r.cpuReady = ready
	if !ready {
		r.players[0].stance = "neutral"
		r.players[1].stance = "neutral"
	}
	return true
}

func (r *room) broadcast(event string) {
	r.mu.Lock()
	peers := r.players
	connections := [2]*websocket.Conn{}
	for i, p := range peers {
		if p != nil {
			connections[i] = p.conn
		}
	}
	states := [2]gameState{r.snapshot(0, event), r.snapshot(1, event)}
	r.mu.Unlock()
	for i, p := range peers {
		if p != nil && connections[i] != nil {
			p.writeMu.Lock()
			_ = connections[i].SetWriteDeadline(time.Now().Add(2 * time.Second))
			_ = connections[i].WriteJSON(states[i])
			p.writeMu.Unlock()
		}
	}
}
