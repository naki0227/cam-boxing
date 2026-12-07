package main

import (
	"log"
	"net/http"
	"os"
)

func main() {
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8787"
	}
	log.Printf("Cam Boxing server listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, newServer()))
}
