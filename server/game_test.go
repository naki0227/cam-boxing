package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
			_, err := r.join()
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
	if _, err := r.join(); err != nil {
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
