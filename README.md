# Cortex

Upload a PDF or text file and ask questions about it. Answers include source documents.

## Run on macOS

Run these commands in the project folder. Skip the first if Podman is already running.

```sh
podman machine start
venv/bin/python run.py
```

Open [Cortex](http://127.0.0.1:8000). [Health](http://127.0.0.1:8000/health) should show `connected`.

1. Sign up with a new email or use a saved API key. Use **Copy API key** before signing out.
2. Upload a searchable PDF or UTF-8 text file and wait for **done**.
3. Click **+ New chat**, ask about the file and check the source below the answer.

Press `Ctrl+C` to stop Cortex, then run `podman-compose down` to stop PostgreSQL.

## First setup only

Install Python 3.11, Podman and podman-compose. Run `podman machine init` only if you have no machine.

```sh
python3.11 -m venv venv
venv/bin/python -m pip install -r requirements.txt
cp -n .env.example .env
```

Set the local database password and four Azure values in `.env`. Use a 1,536-dimensional embedding deployment such as `text-embedding-3-small`. URL-encode special characters in the password.

Run offline tests with `venv/bin/python -m pytest -q`.
