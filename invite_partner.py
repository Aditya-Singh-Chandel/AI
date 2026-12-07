"""Issue one private capability for a consenting pharmacy, on the server machine."""
import os

from app import connect
from partners import invite

if __name__=="__main__":
    print("Private pharmacy link. Open on this host or use the same path on your pilot HTTPS domain.")
    origin = os.getenv("DAWAGHAR_PUBLIC_URL") or "http://127.0.0.1:" + os.getenv("PORT", "8766")
    print(origin.rstrip("/") + "/partners.html#" + invite(connect))
