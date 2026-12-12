package main

import "time"

// A repeating rhythm makes attacks readable and leaves windows to counterpunch.
var cpuPattern = [...]string{
	"neutral", "guard", "neutral", "left_punch",
	"neutral", "guard", "neutral", "right_punch",
	"neutral", "duck", "neutral", "left_hook",
	"neutral", "step_right", "neutral", "right_upper",
}

func (r *room) runCPU(done <-chan struct{}) {
	ticker := time.NewTicker(750 * time.Millisecond)
	defer ticker.Stop()
	step := 0
	for {
		select {
		case <-done:
			return
		case now := <-ticker.C:
			r.mu.Lock()
			ended := r.ended
			ready := r.cpuReady
			r.mu.Unlock()
			if ended {
				return
			}
			if !ready {
				step = 0
				continue
			}
			action := cpuPattern[step%len(cpuPattern)]
			step++
			if r.apply(1, action, now) {
				r.broadcast(action)
			}
		}
	}
}
