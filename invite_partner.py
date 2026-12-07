"""Issue one private capability for a consenting pharmacy, on the server machine."""
from app import connect
from partners import invite

if __name__=="__main__":
    print("Private pharmacy link. Open on this host or use the same path on your pilot HTTPS domain.")
    print("http://127.0.0.1:8766/partners.html#"+invite(connect))
