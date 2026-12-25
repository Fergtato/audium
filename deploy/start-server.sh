#!/bin/sh
# Single image only: runs the request server beside nginx, and again if it stops.
(while :; do node /app/index.mjs; sleep 2; done) &
