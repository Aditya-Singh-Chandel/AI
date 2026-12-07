"""Run the local server with settings from the project .env."""
import os
from pathlib import Path

from dotenv import load_dotenv
import uvicorn


if __name__ == "__main__":
    load_dotenv(Path(__file__).with_name(".env"), encoding="utf-8-sig")
    uvicorn.run("app:app", host=os.getenv("DAWAGHAR_HOST", "127.0.0.1"),
                port=int(os.getenv("PORT", "8766")), access_log=False)
