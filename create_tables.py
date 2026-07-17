from sqlalchemy import text
from app.db.session import engine, Base
from app.models.models import User, Segment, Tag, Route, RouteSegment

def init_db():
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis;"))
    Base.metadata.create_all(bind=engine)
    print("Database tables created successfully.")

if __name__ == "__main__":
    init_db()
