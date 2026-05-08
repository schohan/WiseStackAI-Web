#!/bin/bash

# pull Gemma 3 model
curl https://ollama-dvzo.srv1650544.hstgr.cloud/api/pull -d '{
  "model": "gemma3"
}'

# Use it in API calls
curl https://ollama-dvzo.srv1650544.hstgr.cloud/api/generate -d '{
  "model": "gemma3",
  "prompt": "Hello, how are you?"
}'