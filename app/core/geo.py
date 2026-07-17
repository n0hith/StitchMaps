from typing import List
from shapely.geometry import LineString, Point
from geoalchemy2.shape import to_shape
from app.schemas.schemas import Checkpoint

def checkpoints_to_linestring_wkt(checkpoints: List[Checkpoint]) -> str:
    coords = [(c.lng, c.lat) for c in checkpoints]
    return LineString(coords).wkt

def checkpoint_to_point_wkt(checkpoint: Checkpoint) -> str:
    return Point(checkpoint.lng, checkpoint.lat).wkt

def linestring_geom_to_checkpoints(geom) -> List[Checkpoint]:
    shape = to_shape(geom)
    return [Checkpoint(lat=lat, lng=lng) for lng, lat in shape.coords]

def point_geom_to_checkpoint(geom) -> Checkpoint:
    shape = to_shape(geom)
    return Checkpoint(lat=shape.y, lng=shape.x)
