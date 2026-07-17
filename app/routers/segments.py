from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from geoalchemy2.elements import WKTElement
from geoalchemy2.functions import ST_DWithin, ST_GeogFromText
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.models import Segment, Tag, User, SegmentUpvote, SegmentComment
from app.schemas.schemas import SegmentCreate, SegmentOut, SegmentSummary, Checkpoint, CommentCreate, CommentOut
from app.routers.users import get_current_user, get_current_user_optional
from app.core.geo import (
    checkpoints_to_linestring_wkt,
    checkpoint_to_point_wkt,
    linestring_geom_to_checkpoints,
    point_geom_to_checkpoint,
)

router = APIRouter(prefix="/segments", tags=["segments"])


def _segment_to_out(seg: Segment, current_user: Optional[User] = None) -> SegmentOut:
    has_upvoted = False
    if current_user:
        has_upvoted = any(u.user_id == current_user.id for u in seg.upvotes)
    return SegmentOut(
        id=seg.id,
        name=seg.name,
        description=seg.description,
        checkpoints=linestring_geom_to_checkpoints(seg.geom),
        checkpoint_count=seg.checkpoint_count,
        tags=[t.name for t in seg.tags],
        creator_id=seg.creator_id,
        created_at=seg.created_at,
        upvote_count=len(seg.upvotes),
        has_upvoted=has_upvoted,
    )


def _segment_to_summary(seg: Segment) -> SegmentSummary:
    return SegmentSummary(
        id=seg.id,
        name=seg.name,
        start=point_geom_to_checkpoint(seg.start_point),
        end=point_geom_to_checkpoint(seg.end_point),
        tags=[t.name for t in seg.tags],
    )


@router.post("/", response_model=SegmentOut, status_code=201)
def create_segment(
    payload: SegmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    # Resolve or create tags
    tag_objs = []
    for tag_name in payload.tags:
        clean_name = tag_name.lower().strip().lstrip("#")
        if not clean_name:
            continue
        tag = db.query(Tag).filter(Tag.name == clean_name).first()
        if not tag:
            tag = Tag(name=clean_name)
            db.add(tag)
            db.flush()
        tag_objs.append(tag)

    line_wkt = checkpoints_to_linestring_wkt(payload.checkpoints)
    start_wkt = checkpoint_to_point_wkt(payload.checkpoints[0])
    end_wkt = checkpoint_to_point_wkt(payload.checkpoints[-1])

    segment = Segment(
        name=payload.name,
        description=payload.description,
        creator_id=current_user.id,
        geom=WKTElement(line_wkt, srid=4326),
        start_point=WKTElement(start_wkt, srid=4326),
        end_point=WKTElement(end_wkt, srid=4326),
        checkpoint_count=len(payload.checkpoints),
        tags=tag_objs,
    )
    db.add(segment)
    db.commit()
    db.refresh(segment)
    return _segment_to_out(segment, current_user)


@router.get("/", response_model=List[SegmentOut])
def list_segments(
    tag: Optional[str] = Query(None, description="Filter by a single tag, e.g. 'scenic'"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    q = db.query(Segment)
    if tag:
        clean = tag.lower().strip().lstrip("#")
        q = q.join(Segment.tags).filter(Tag.name == clean)
    return [_segment_to_out(s, current_user) for s in q.all()]


@router.get("/nearby", response_model=List[SegmentSummary])
def find_nearby_segments(
    lat: float,
    lng: float,
    radius_m: float = 300,
    db: Session = Depends(get_db),
):
    """
    Find segments whose start OR end point lies within radius_m meters of
    the given point. This powers the "stitching" feature: given the end of
    one segment, find candidate segments to continue the route.
    """
    point_wkt = f"POINT({lng} {lat})"
    target = ST_GeogFromText(point_wkt)

    matches = (
        db.query(Segment)
        .filter(
            (ST_DWithin(Segment.start_point, target, radius_m))
            | (ST_DWithin(Segment.end_point, target, radius_m))
        )
        .all()
    )
    return [_segment_to_summary(s) for s in matches]


@router.get("/{segment_id}", response_model=SegmentOut)
def get_segment(
    segment_id: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    seg = db.query(Segment).filter(Segment.id == segment_id).first()
    if not seg:
        raise HTTPException(status_code=404, detail="Segment not found.")
    return _segment_to_out(seg, current_user)


@router.post("/{segment_id}/upvote", status_code=200)
def toggle_segment_upvote(
    segment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    seg = db.query(Segment).filter(Segment.id == segment_id).first()
    if not seg:
        raise HTTPException(status_code=404, detail="Segment not found.")
    
    upvote = db.query(SegmentUpvote).filter(
        SegmentUpvote.segment_id == segment_id,
        SegmentUpvote.user_id == current_user.id
    ).first()
    
    if upvote:
        db.delete(upvote)
        db.commit()
        status = "removed"
    else:
        new_upvote = SegmentUpvote(segment_id=segment_id, user_id=current_user.id)
        db.add(new_upvote)
        db.commit()
        status = "added"
        
    upvote_count = db.query(SegmentUpvote).filter(SegmentUpvote.segment_id == segment_id).count()
    return {"status": status, "upvote_count": upvote_count}


@router.post("/{segment_id}/comments", response_model=CommentOut, status_code=201)
def add_segment_comment(
    segment_id: str,
    payload: CommentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    seg = db.query(Segment).filter(Segment.id == segment_id).first()
    if not seg:
        raise HTTPException(status_code=404, detail="Segment not found.")
        
    comment = SegmentComment(
        segment_id=segment_id,
        user_id=current_user.id,
        content=payload.content
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    
    return CommentOut(
        id=comment.id,
        username=current_user.username,
        content=comment.content,
        created_at=comment.created_at
    )


@router.get("/{segment_id}/comments", response_model=List[CommentOut])
def list_segment_comments(segment_id: str, db: Session = Depends(get_db)):
    seg = db.query(Segment).filter(Segment.id == segment_id).first()
    if not seg:
        raise HTTPException(status_code=404, detail="Segment not found.")
        
    comments = db.query(SegmentComment).filter(SegmentComment.segment_id == segment_id).order_by(SegmentComment.created_at.asc()).all()
    
    return [
        CommentOut(
            id=c.id,
            username=c.user.username,
            content=c.content,
            created_at=c.created_at
        ) for c in comments
    ]

