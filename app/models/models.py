import uuid
from datetime import datetime

from geoalchemy2 import Geography
from sqlalchemy import (
    Column,
    String,
    DateTime,
    ForeignKey,
    Integer,
    Table,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.db.session import Base


def gen_uuid():
    return str(uuid.uuid4())


# --- Association table: many-to-many between segments and tags ---
segment_tags = Table(
    "segment_tags",
    Base.metadata,
    Column("segment_id", UUID(as_uuid=False), ForeignKey("segments.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", UUID(as_uuid=False), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
)


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    segments = relationship("Segment", back_populates="creator")
    routes = relationship("Route", back_populates="creator")
    
    segment_upvotes = relationship("SegmentUpvote", back_populates="user", cascade="all, delete-orphan")
    route_upvotes = relationship("RouteUpvote", back_populates="user", cascade="all, delete-orphan")
    segment_comments = relationship("SegmentComment", back_populates="user", cascade="all, delete-orphan")
    route_comments = relationship("RouteComment", back_populates="user", cascade="all, delete-orphan")


class Tag(Base):
    __tablename__ = "tags"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    name = Column(String(50), unique=True, nullable=False, index=True)

    segments = relationship("Segment", secondary=segment_tags, back_populates="tags")


class Segment(Base):
    """
    A Segment is the atomic unit of the platform: an ordered path (>=3
    checkpoints) between a start node and an end node. Routes are built
    by "stitching" segments together.
    """
    __tablename__ = "segments"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    name = Column(String(150), nullable=False)
    description = Column(String(1000), nullable=True)
    creator_id = Column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)

    # Full ordered path as a LineString (checkpoints connected in sequence)
    geom = Column(Geography(geometry_type="LINESTRING", srid=4326), nullable=False)

    # Denormalized start/end points enable fast "find segments near this point"
    # queries for the stitching feature, without parsing the LineString each time.
    start_point = Column(Geography(geometry_type="POINT", srid=4326), nullable=False)
    end_point = Column(Geography(geometry_type="POINT", srid=4326), nullable=False)

    checkpoint_count = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    creator = relationship("User", back_populates="segments")
    tags = relationship("Tag", secondary=segment_tags, back_populates="segments")
    route_links = relationship("RouteSegment", back_populates="segment")
    
    upvotes = relationship("SegmentUpvote", back_populates="segment", cascade="all, delete-orphan")
    comments = relationship("SegmentComment", back_populates="segment", cascade="all, delete-orphan")


class Route(Base):
    """
    A Route is an ordered sequence of Segments (stitched together).
    """
    __tablename__ = "routes"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    name = Column(String(150), nullable=False)
    description = Column(String(1000), nullable=True)
    creator_id = Column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    creator = relationship("User", back_populates="routes")
    segment_links = relationship(
        "RouteSegment",
        back_populates="route",
        order_by="RouteSegment.order_index",
        cascade="all, delete-orphan",
    )
    
    upvotes = relationship("RouteUpvote", back_populates="route", cascade="all, delete-orphan")
    comments = relationship("RouteComment", back_populates="route", cascade="all, delete-orphan")


class RouteSegment(Base):
    """
    Association object (not a plain table) because it carries an
    order_index — the position of this segment within the route.
    """
    __tablename__ = "route_segments"
    __table_args__ = (UniqueConstraint("route_id", "order_index", name="uq_route_order"),)

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    route_id = Column(UUID(as_uuid=False), ForeignKey("routes.id", ondelete="CASCADE"), nullable=False)
    segment_id = Column(UUID(as_uuid=False), ForeignKey("segments.id"), nullable=False)
    order_index = Column(Integer, nullable=False)

    route = relationship("Route", back_populates="segment_links")
    segment = relationship("Segment", back_populates="route_links")


class SegmentUpvote(Base):
    __tablename__ = "segment_upvotes"
    __table_args__ = (UniqueConstraint("segment_id", "user_id", name="uq_segment_user_upvote"),)

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    segment_id = Column(UUID(as_uuid=False), ForeignKey("segments.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    segment = relationship("Segment", back_populates="upvotes")
    user = relationship("User", back_populates="segment_upvotes")


class RouteUpvote(Base):
    __tablename__ = "route_upvotes"
    __table_args__ = (UniqueConstraint("route_id", "user_id", name="uq_route_user_upvote"),)

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    route_id = Column(UUID(as_uuid=False), ForeignKey("routes.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    route = relationship("Route", back_populates="upvotes")
    user = relationship("User", back_populates="route_upvotes")


class SegmentComment(Base):
    __tablename__ = "segment_comments"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    segment_id = Column(UUID(as_uuid=False), ForeignKey("segments.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content = Column(String(1000), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    segment = relationship("Segment", back_populates="comments")
    user = relationship("User", back_populates="segment_comments")


class RouteComment(Base):
    __tablename__ = "route_comments"

    id = Column(UUID(as_uuid=False), primary_key=True, default=gen_uuid)
    route_id = Column(UUID(as_uuid=False), ForeignKey("routes.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content = Column(String(1000), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    route = relationship("Route", back_populates="comments")
    user = relationship("User", back_populates="route_comments")

