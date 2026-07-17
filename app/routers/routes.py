from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.models import Route, RouteSegment, Segment, User, RouteUpvote, RouteComment
from app.schemas.schemas import RouteCreate, RouteOut, SegmentSummary, CommentCreate, CommentOut
from app.routers.users import get_current_user, get_current_user_optional
from app.core.geo import point_geom_to_checkpoint

router = APIRouter(prefix="/routes", tags=["routes"])


def _segment_to_summary(seg: Segment) -> SegmentSummary:
    return SegmentSummary(
        id=seg.id,
        name=seg.name,
        start=point_geom_to_checkpoint(seg.start_point),
        end=point_geom_to_checkpoint(seg.end_point),
        tags=[t.name for t in seg.tags],
    )


def _route_to_out(route: Route, current_user: Optional[User] = None) -> RouteOut:
    ordered_segments = [link.segment for link in sorted(route.segment_links, key=lambda l: l.order_index)]
    has_upvoted = False
    if current_user:
        has_upvoted = any(u.user_id == current_user.id for u in route.upvotes)
    return RouteOut(
        id=route.id,
        name=route.name,
        description=route.description,
        creator_id=route.creator_id,
        created_at=route.created_at,
        segments=[_segment_to_summary(s) for s in ordered_segments],
        upvote_count=len(route.upvotes),
        has_upvoted=has_upvoted,
    )


@router.post("/", response_model=RouteOut, status_code=201)
def create_route(
    payload: RouteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    segments = db.query(Segment).filter(Segment.id.in_(payload.segment_ids)).all()
    found_ids = {s.id for s in segments}
    missing = [sid for sid in payload.segment_ids if sid not in found_ids]
    if missing:
        raise HTTPException(status_code=404, detail=f"Segment(s) not found: {missing}")

    route = Route(
        name=payload.name,
        description=payload.description,
        creator_id=current_user.id,
    )
    db.add(route)
    db.flush()  # get route.id before creating links

    segments_by_id = {s.id: s for s in segments}
    for idx, seg_id in enumerate(payload.segment_ids):
        db.add(RouteSegment(route_id=route.id, segment_id=segments_by_id[seg_id].id, order_index=idx))

    db.commit()
    db.refresh(route)
    return _route_to_out(route, current_user)


@router.get("/", response_model=List[RouteOut])
def list_routes(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    return [_route_to_out(r, current_user) for r in db.query(Route).all()]


@router.get("/{route_id}", response_model=RouteOut)
def get_route(
    route_id: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    route = db.query(Route).filter(Route.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found.")
    return _route_to_out(route, current_user)


@router.post("/{route_id}/upvote", status_code=200)
def toggle_route_upvote(
    route_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    route = db.query(Route).filter(Route.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found.")
    
    upvote = db.query(RouteUpvote).filter(
        RouteUpvote.route_id == route_id,
        RouteUpvote.user_id == current_user.id
    ).first()
    
    if upvote:
        db.delete(upvote)
        db.commit()
        status = "removed"
    else:
        new_upvote = RouteUpvote(route_id=route_id, user_id=current_user.id)
        db.add(new_upvote)
        db.commit()
        status = "added"
        
    upvote_count = db.query(RouteUpvote).filter(RouteUpvote.route_id == route_id).count()
    return {"status": status, "upvote_count": upvote_count}


@router.post("/{route_id}/comments", response_model=CommentOut, status_code=201)
def add_route_comment(
    route_id: str,
    payload: CommentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    route = db.query(Route).filter(Route.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found.")
        
    comment = RouteComment(
        route_id=route_id,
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


@router.get("/{route_id}/comments", response_model=List[CommentOut])
def list_route_comments(route_id: str, db: Session = Depends(get_db)):
    route = db.query(Route).filter(Route.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found.")
        
    comments = db.query(RouteComment).filter(RouteComment.route_id == route_id).order_by(RouteComment.created_at.asc()).all()
    
    return [
        CommentOut(
            id=c.id,
            username=c.user.username,
            content=c.content,
            created_at=c.created_at
        ) for c in comments
    ]

