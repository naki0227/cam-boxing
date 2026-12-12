package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestRoomCapacityAndAuthorization(t *testing.T) {
	handler := newServer()
	request := func(method, path string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(method, path, nil))
		return response
	}
	res := request(http.MethodPost, "/api/rooms")
	if res.Code != http.StatusCreated {
		t.Fatalf("create: %d", res.Code)
	}
	var created map[string]string
	if err := json.NewDecoder(res.Body).Decode(&created); err != nil {
		t.Fatal(err)
	}
	id := created["roomId"]
	if id == "" || created["token"] == "" {
		t.Fatal("missing room credentials")
	}
	join := request(http.MethodPost, "/api/rooms/"+id+"/join")
	if join.Code != http.StatusOK {
		t.Fatalf("join: %d", join.Code)
	}
	full := request(http.MethodPost, "/api/rooms/"+id+"/join")
	if full.Code != http.StatusConflict {
		t.Fatalf("expected full room: %d", full.Code)
	}
	invalid := request(http.MethodGet, "/api/rooms/"+id+"/ws?token=invalid")
	if invalid.Code != http.StatusUnauthorized {
		t.Fatalf("invalid token accepted: %d", invalid.Code)
	}
	foreign := httptest.NewRequest(http.MethodGet, "/api/rooms/"+id+"/ws?token="+created["token"], nil)
	foreign.Header.Set("Origin", "https://untrusted.example")
	denied := httptest.NewRecorder()
	handler.ServeHTTP(denied, foreign)
	if denied.Code != http.StatusForbidden {
		t.Fatalf("foreign origin accepted: %d", denied.Code)
	}
}

func TestConcurrentJoinHasOneWinner(t *testing.T) {
	r := newRoom()
	var wg sync.WaitGroup
	results := make(chan bool, 20)
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := r.joinAs("ren")
			results <- err == nil
		}()
	}
	wg.Wait()
	close(results)
	winners := 0
	for success := range results {
		if success {
			winners++
		}
	}
	if winners != 1 {
		t.Fatalf("expected one successful join, got %d", winners)
	}
}

func TestAuthoritativeDamageAndGuard(t *testing.T) {
	r := newRoom()
	if _, err := r.joinAs("ren"); err != nil {
		t.Fatal(err)
	}
	r.players[0].conn = &websocket.Conn{}
	r.players[1].conn = &websocket.Conn{}
	now := time.Now()
	if !r.apply(1, "guard", now) {
		t.Fatal("guard rejected")
	}
	if !r.apply(0, "left_punch", now) {
		t.Fatal("punch rejected")
	}
	if got := r.players[1].hp; got != 100 {
		t.Fatalf("guard should block damage: %d", got)
	}
	if r.apply(0, "right_punch", now.Add(100*time.Millisecond)) {
		t.Fatal("cooldown bypassed")
	}
	r.apply(1, "neutral", now)
	if !r.apply(0, "right_punch", now.Add(500*time.Millisecond)) {
		t.Fatal("second punch rejected")
	}
	if got := r.players[1].hp; got != 90 {
		t.Fatalf("server damage mismatch: %d", got)
	}
	if r.apply(0, "fake_action", now.Add(time.Second)) {
		t.Fatal("unknown action accepted")
	}
}

func TestCPURoomAndDamage(t *testing.T) {
	handler := newServer()
	created := httptest.NewRecorder()
	handler.ServeHTTP(created, httptest.NewRequest(http.MethodPost, "/api/cpu/rooms", nil))
	if created.Code != http.StatusCreated {
		t.Fatalf("create CPU room: %d", created.Code)
	}
	var credentials map[string]string
	if err := json.NewDecoder(created.Body).Decode(&credentials); err != nil {
		t.Fatal(err)
	}
	joined := httptest.NewRecorder()
	handler.ServeHTTP(joined, httptest.NewRequest(http.MethodPost, "/api/rooms/"+credentials["roomId"]+"/join", nil))
	if joined.Code != http.StatusConflict {
		t.Fatalf("CPU room accepted second player: %d", joined.Code)
	}
	r := newCPURoom()
	if _, p := r.playerFor(""); p != nil {
		t.Fatal("CPU accepted empty token")
	}
	r.players[0].conn = &websocket.Conn{}
	if state := r.snapshot(0, ""); state.Ready || state.Mode != "cpu" {
		t.Fatalf("CPU room started before calibration: %+v", state)
	}
	now := time.Now()
	if r.apply(1, "left_punch", now) || r.players[0].hp != 100 {
		t.Fatal("CPU attacked before calibration")
	}
	if !r.setCPUReady(0, true) || !r.snapshot(0, "").Ready {
		t.Fatal("CPU room did not start")
	}
	if !r.apply(0, "left_punch", now) || r.players[1].hp != 90 {
		t.Fatal("player punch did not damage CPU")
	}
	if !r.apply(0, "guard", now) || !r.apply(1, "left_punch", now) || r.players[0].hp != 100 {
		t.Fatal("player guard did not block CPU")
	}
	if !r.apply(0, "neutral", now) || !r.apply(1, "right_punch", now.Add(time.Second)) || r.players[0].hp != 90 {
		t.Fatal("CPU punch did not damage player")
	}
	if !r.setCPUReady(0, false) || r.snapshot(0, "").Ready || r.apply(1, "left_punch", now.Add(2*time.Second)) {
		t.Fatal("CPU room did not pause")
	}
}

func TestCPUWebSocketStartsAfterReady(t *testing.T) {
	testServer := httptest.NewServer(newServer())
	defer testServer.Close()
	response, err := http.Post(testServer.URL+"/api/cpu/rooms", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var credentials map[string]string
	if err := json.NewDecoder(response.Body).Decode(&credentials); err != nil {
		t.Fatal(err)
	}
	wsURL := strings.Replace(testServer.URL, "http://", "ws://", 1) + "/api/rooms/" + credentials["roomId"] + "/ws?token=" + credentials["token"]
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	var state gameState
	if err := conn.ReadJSON(&state); err != nil {
		t.Fatal(err)
	}
	if state.Ready || state.HP[0] != 100 {
		t.Fatalf("CPU began before ready: %+v", state)
	}
	if err := conn.WriteJSON(map[string]any{"type": "ready", "ready": true}); err != nil {
		t.Fatal(err)
	}
	if err := conn.SetReadDeadline(time.Now().Add(5 * time.Second)); err != nil {
		t.Fatal(err)
	}
	for {
		if err := conn.ReadJSON(&state); err != nil {
			t.Fatal(err)
		}
		if state.HP[0] < 100 {
			if !state.Ready || state.Mode != "cpu" {
				t.Fatalf("invalid CPU attack state: %+v", state)
			}
			return
		}
	}
}

func TestDirectionalDefense(t *testing.T) {
	for _, tc := range []struct {
		move, defense string
		hit           bool
	}{
		{"left_punch", "step_right", false}, {"left_hook", "step_right", true}, {"right_hook", "duck", false}, {"right_upper", "duck", true}, {"left_upper", "guard", false}, {"right_upper", "step_left", false},
	} {
		r := newCPURoom()
		r.players[0].conn = &websocket.Conn{}
		r.setCPUReady(0, true)
		now := time.Now()
		if !r.apply(0, tc.defense, now) || !r.apply(1, tc.move, now) {
			t.Fatal(tc)
		}
		s := r.snapshot(0, "")
		if s.Strikes[1].Seq != 1 || s.Strikes[1].Move != tc.move || s.Strikes[1].Hit != tc.hit || (s.HP[0] == 90) != tc.hit {
			t.Fatal(tc, s)
		}
	}
}

func TestFighterSelection(t *testing.T) {
	for _, name := range []string{"ren", "oni", "vex", "sol", "invalid", ""} {
		req := httptest.NewRequest("POST", "/api/cpu/rooms?fighter="+name, nil)
		s := &server{rooms: make(map[string]*room)}
		res := httptest.NewRecorder()
		s.createCPU(res, req)
		var data map[string]string
		if err := json.NewDecoder(res.Body).Decode(&data); err != nil {
			t.Fatal(err)
		}
		r := s.get(data["roomId"])
		pair := r.snapshot(0, "").Fighters
		expected := name
		if name == "" || name == "invalid" {
			expected = "kai"
		}
		if pair[0] != expected || pair[1] == "" || pair[1] == expected {
			t.Fatalf("unexpected fighters for %q: %v", name, pair)
		}
	}
}
