from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, EmailStr, field_validator

class Checkpoint(BaseModel):
    lat: float
    lng: float

class UserCreate(BaseModel):
    username: str
    email: EmailStr
    password: str

class UserLogin(BaseModel):
    username: str
    password: str

class UserOut(BaseModel):
    id: str
    username: str
    email: str
    created_at: datetime

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str


class CommentCreate(BaseModel):
    content: str


class CommentOut(BaseModel):
    id: str
    username: str
    content: str
    created_at: datetime

    class Config:
        from_attributes = True

class SegmentCreate(BaseModel):
    name: str
    description: Optional[str] = None
    checkpoints: List[Checkpoint]
    tags: List[str] = []

    @field_validator("checkpoints")
    @classmethod
    def validate_checkpoints(cls, v):
        if len(v) < 3:
            raise ValueError("Segment must have at least 3 checkpoints.")
        return v

class SegmentOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    checkpoints: List[Checkpoint]
    checkpoint_count: int
    tags: List[str]
    creator_id: str
    created_at: datetime
    upvote_count: int = 0
    has_upvoted: bool = False

    class Config:
        from_attributes = True

class SegmentSummary(BaseModel):
    id: str
    name: str
    start: Checkpoint
    end: Checkpoint
    tags: List[str]

    class Config:
        from_attributes = True

class RouteCreate(BaseModel):
    name: str
    description: Optional[str] = None
    segment_ids: List[str]

class RouteOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    creator_id: str
    created_at: datetime
    segments: List[SegmentSummary]
    upvote_count: int = 0
    has_upvoted: bool = False

    class Config:
        from_attributes = True
