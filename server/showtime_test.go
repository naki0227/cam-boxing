package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func bout() *room {
	r := newCPURoom()
	r.players[0].conn = &websocket.Conn{}
	r.setCPUReady(0, true)
	return r
}

func TestCommandWindow(t *testing.T) {
	for _, tc := range []struct {
		gap     int
		stance  string
		special bool
		hp      int
	}{
		{350, "neutral", true, 54}, {720, "neutral", true, 54}, {721, "neutral", false, 70}, {400, "guard", true, 80}, {400, "duck", true, 80}, {400, "step_left", true, 80},
	} {
		r := bout()
		now := time.Now()
		gap := time.Duration(tc.gap) * time.Millisecond
		r.apply(0, "left_punch", now)
		r.apply(0, "left_punch", now.Add(gap))
		r.apply(1, tc.stance, now.Add(gap))
		r.apply(0, "right_punch", now.Add(gap*2))
		state := r.snapshot(0, "")
		if state.Strikes[0].Special != tc.special || state.HP[1] != tc.hp {
			t.Fatal(tc, state)
		}
		if r.apply(0, "special", now.Add(time.Second*3)) {
			t.Fatal("client selected special")
		}
	}
}
func TestCounterStaminaAndJudging(t *testing.T) {
	r := bout()
	now := time.Now()
	r.apply(0, "guard", now)
	r.apply(1, "left_punch", now)
	r.apply(0, "right_punch", now.Add(200*time.Millisecond))
	if !r.players[0].strike.Counter || r.players[1].hp != 86 {
		t.Fatal("counter")
	}
	r.players[0].stamina = 0
	if r.apply(0, "left_punch", now.Add(time.Second)) {
		t.Fatal("exhausted")
	}
	r.setCPUReady(0, false)
	if r.tick() {
		t.Fatal("paused clock")
	}
	r.setCPUReady(0, true)
	for i := 0; i < 120; i++ {
		r.tick()
	}
	if r.snapshot(0, "").Round != 2 || r.players[0].stamina != 100 {
		t.Fatal("round")
	}
	for i := 0; i < 240; i++ {
		r.tick()
	}
	if !r.ended || r.reason != "DECISION" || r.winner != 0 {
		t.Fatal("result")
	}
}

func TestRankedMatch(t *testing.T) {
	ts := httptest.NewServer(newServer())
	defer ts.Close()
	queue := func() *websocket.Conn {
		res, err := http.Post(ts.URL+"/api/league", "application/json", nil)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var info map[string]string
		if err := json.NewDecoder(res.Body).Decode(&info); err != nil {
			t.Fatal(err)
		}
		ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(ts.URL, "http")+"/api/rooms/"+info["roomId"]+"/ws?token="+info["token"], nil)
		if err != nil {
			t.Fatal(err)
		}
		ws.SetReadDeadline(time.Now().Add(4 * time.Second))
		return ws
	}
	a := queue()
	defer a.Close()
	var state gameState
	if err := a.ReadJSON(&state); err != nil || state.Ready || !state.Ranked {
		t.Fatal(err, state)
	}
	b := queue()
	defer b.Close()
	if err := b.ReadJSON(&state); err != nil || !state.Ready || state.You != 1 {
		t.Fatal(err, state)
	}
	b.Close()
	for !state.Ended {
		if err := a.ReadJSON(&state); err != nil {
			t.Fatal(err)
		}
	}
	if state.Winner != 0 || state.Reason != "FORFEIT" {
		t.Fatal(state)
	}
	res, err := http.Get(ts.URL + "/api/league")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var board struct{ Top []rating }
	if err := json.NewDecoder(res.Body).Decode(&board); err != nil || len(board.Top) != 2 || board.Top[0].Points != 1016 || board.Top[1].Points != 984 {
		t.Fatal(err, board)
	}
}

func TestFinisherFollowsFinalGesture(t *testing.T) {
	for _, test := range []struct {
		move, defense string
		hit           bool
	}{
		{"left_hook", "step_right", true}, {"right_hook", "duck", false},
		{"left_upper", "duck", true}, {"right_upper", "step_left", false},
		{"right_punch", "duck", false}, {"right_punch", "neutral", true},
	} {
		r := bout()
		now := time.Now()
		r.apply(0, "left_punch", now)
		r.apply(0, "left_punch", now.Add(400*time.Millisecond))
		r.apply(1, test.defense, now.Add(600*time.Millisecond))
		r.apply(0, test.move, now.Add(800*time.Millisecond))
		s := r.players[0].strike
		if !s.Special || s.Move != test.move || s.Hit != test.hit || test.hit && s.Damage != 26 {
			t.Fatal(test, s)
		}
	}
}
