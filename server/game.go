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
	fighter   string
	stamina   int
	jabs      int
	combo     int
	lastHit   time.Time
	id        string
	token     string
	conn      *websocket.Conn
	writeMu   sync.Mutex
	hp        int
	stance    string
	lastPunch time.Time
	strike    strike
}

type room struct {
	sendMu   sync.Mutex
	ticks    int
	reason   string
	winner   int
	ranked   bool
	started  bool
	league   *league
	mu       sync.Mutex
	id       string
	players  [2]*player
	cpu      bool
	cpuReady bool
	ended    bool
	updated  time.Time
}

type strike struct {
	Special bool   `json:"special"`
	Counter bool   `json:"counter"`
	Damage  int    `json:"damage"`
	Combo   int    `json:"combo"`
	Jabs    int    `json:"jabs"`
	Seq     int    `json:"seq"`
	Move    string `json:"move"`
	Hit     bool   `json:"hit"`
}
type gameState struct {
	Fighters [2]string `json:"fighters"`
	Round    int       `json:"round"`
	Seconds  int       `json:"seconds"`
	Stamina  [2]int    `json:"stamina"`
	Reason   string    `json:"reason"`
	Ranked   bool      `json:"ranked"`
	Strikes  [2]strike `json:"strikes"`
	Type     string    `json:"type"`
	You      int       `json:"you"`
	HP       [2]int    `json:"hp"`
	Stances  [2]string `json:"stances"`
	Ready    bool      `json:"ready"`
	Ended    bool      `json:"ended"`
	Winner   int       `json:"winner"`
	Event    string    `json:"event,omitempty"`
	Mode     string    `json:"mode"`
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
	r.players[0] = &player{stamina: 100, token: randomID(24), hp: 100, stance: "neutral"}
	return r
}

func newCPURoom() *room {
	r := newRoom()
	r.cpu = true
	r.players[1] = &player{stamina: 100, hp: 100, stance: "neutral"}
	return r
}

func (r *room) joinAs(fighter string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.ranked || r.players[1] != nil {
		return "", errors.New("room is full")
	}
	r.players[1] = &player{fighter: fighter, stamina: 100, token: randomID(24), hp: 100, stance: "neutral"}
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
	state.Round = min(3, 1+r.ticks/120)
	state.Seconds = 30 - (r.ticks%120)/4
	if r.ticks >= 360 {
		state.Seconds = 0
	}
	state.Ranked = r.ranked
	state.Reason = r.reason
	if r.ended {
		state.Winner = r.winner
	}
	state.Mode = "pvp"
	if r.cpu {
		state.Mode = "cpu"
	}
	state.Ready = r.players[0] != nil && r.players[1] != nil && r.players[0].conn != nil && ((!r.cpu && r.players[1].conn != nil) || (r.cpu && r.cpuReady))
	for i, p := range r.players {
		if p != nil {
			state.Fighters[i] = p.fighter
			state.Strikes[i] = p.strike
			state.HP[i] = p.hp
			state.Stances[i] = p.stance
			state.Stamina[i] = p.stamina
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
		if other == nil || (other.conn == nil && !(r.cpu && slot == 0)) || p.stamina < 12 || now.Sub(p.lastPunch) < 225*time.Millisecond {
			return false
		}
		p.strike = strike{Seq: p.strike.Seq + 1, Move: action}
		p.stamina -= 12
		if now.Sub(p.lastPunch) > 720*time.Millisecond {
			p.jabs = 0
		}
		if action == "left_punch" {
			p.jabs = min(2, p.jabs+1)
		} else {
			p.strike.Special = p.jabs == 2
			p.jabs = 0
		}
		p.strike.Jabs = p.jabs
		p.lastPunch = now
		p.stance = action
		hook := action == "left_hook" || action == "right_hook"
		upper := action == "left_upper" || action == "right_upper"
		lateral := other.stance == "step_left" || other.stance == "step_right" || other.stance == "weave_left" || other.stance == "weave_right"
		if other.stance != "guard" && (other.stance != "duck" || upper) && (!lateral || hook) {
			p.strike.Hit = true
			damage := 10
			if p.strike.Special {
				damage = 26
			}
			if age := now.Sub(other.lastPunch); age >= 0 && age < 350*time.Millisecond && !other.strike.Hit {
				p.strike.Counter = true
				damage += 4
			}
			if now.Sub(p.lastHit) > time.Second {
				p.combo = 0
			}
			p.combo++
			p.lastHit = now
			other.combo = 0
			p.strike.Combo = p.combo
			p.strike.Damage = min(damage, other.hp)
			other.hp -= damage
			if other.hp <= 0 {
				other.hp = 0
				r.finish(slot, "KO")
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
		r.resetChains()
		r.players[0].stance = "neutral"
		r.players[1].stance = "neutral"
	}
	return true
}

func (r *room) broadcast(event string) {
	r.sendMu.Lock()
	defer r.sendMu.Unlock()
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

// Call with the room locked. Score a ranked result exactly once.
func (r *room) finish(winner int, reason string) {
	if r.ended {
		return
	}
	r.ended = true
	r.reason = reason
	r.winner = winner
	if r.ranked && r.league != nil {
		r.league.record(r, winner)
	}
}

func (r *room) resetChains() {
	for _, p := range r.players {
		if p != nil {
			p.combo = 0
			p.jabs = 0
			p.lastHit = time.Time{}
		}
	}
}

func (r *room) tick() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.ended || !r.snapshot(0, "").Ready {
		return false
	}
	r.ticks++
	for _, p := range r.players {
		p.stamina = min(100, p.stamina+4)
	}
	if r.ticks == 360 {
		a, b := r.players[0].hp, r.players[1].hp
		winner := -1
		if a > b {
			winner = 0
		} else if b > a {
			winner = 1
		}
		r.finish(winner, "DECISION")
	} else if r.ticks%120 == 0 {
		r.resetChains()
		for _, p := range r.players {
			p.stamina = 100
		}
	}
	return true
}

func (r *room) clock(done <-chan struct{}) {
	t := time.NewTicker(250 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-done:
			return
		case <-t.C:
			if r.tick() {
				r.broadcast("clock")
			}
		}
	}
}
