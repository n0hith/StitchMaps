import uuid
from datetime import datetime
import urllib.request
import json
import time
from geoalchemy2.elements import WKTElement
from sqlalchemy.orm import Session

from app.db.session import SessionLocal, Base
from app.models.models import User, Segment, Tag, Route, RouteSegment
from app.core.security import get_password_hash

def seed_data():
    db = SessionLocal()
    try:
        # 1. Create a default user
        user = db.query(User).filter(User.username == "admin").first()
        if not user:
            user = User(
                username="admin",
                email="admin@routeexchange.org",
                hashed_password=get_password_hash("password123")
            )
            db.add(user)
            db.flush()
            print("Default user 'admin' created.")
        else:
            print("Default user 'admin' already exists.")

        # 2. Create Tags
        tags_cache = {}
        def get_or_create_tag(name: str):
            clean_name = name.lower().strip()
            if clean_name in tags_cache:
                return tags_cache[clean_name]
            tag = db.query(Tag).filter(Tag.name == clean_name).first()
            if not tag:
                tag = Tag(name=clean_name)
                db.add(tag)
                db.flush()
            tags_cache[clean_name] = tag
            return tag

        # Clean existing routes, segments, tags to start fresh
        db.query(RouteSegment).delete()
        db.query(Route).delete()
        db.query(Segment).delete()
        db.query(Tag).delete()
        db.commit()
        print("Cleared old database tables.")

        # 3. Define Miyapur & RDB Coconut Grove segments
        raw_segments = [
            # --- Hyderabad, Miyapur segments ---
            {
                "name": "Miyapur Metro Sidewalk",
                "description": "Sidewalk run along Mumbai Highway connecting Miyapur Metro station to Allwyn X Roads.",
                "checkpoints": [(17.4968, 78.3614), (17.4940, 78.3612), (17.4912, 78.3610)],
                "tags": ["busy", "wellLit", "highway", "flat"]
            },
            {
                "name": "Metro Park Green Path",
                "description": "Scenic quiet park path starting near Miyapur Metro, heading northwest through the gardens.",
                "checkpoints": [(17.4968, 78.3614), (17.4969, 78.3580), (17.4955, 78.3585)],
                "tags": ["shaded", "quiet", "scenic", "park"]
            },
            {
                "name": "Nadigada Residential Shortcut",
                "description": "Dirt track pathway running through the quiet Nadigada colony back to Allwyn Roads.",
                "checkpoints": [(17.4955, 78.3585), (17.4940, 78.3590), (17.4912, 78.3610)],
                "tags": ["quiet", "shortcut", "dirtPath"]
            },
            {
                "name": "Calvary Temple Road",
                "description": "Paved pathway with lighting leading eastwards to Calvary Temple from the Metro Station.",
                "checkpoints": [(17.4968, 78.3614), (17.4975, 78.3650), (17.4980, 78.3680)],
                "tags": ["wellLit", "paved", "busy", "historic"]
            },
            {
                "name": "Gangaram Cheruvu Lakeside",
                "description": "Lovely lakeside walk along the banks of Gangaram Cheruvu (Miyapur Lake). Great for morning runs.",
                "checkpoints": [(17.4912, 78.3610), (17.4900, 78.3570), (17.4880, 78.3530)],
                "tags": ["scenic", "shaded", "windy", "lake"]
            },
            {
                "name": "Hafeezpet Connector Walk",
                "description": "Paved sidewalk pathway heading from the Calvary Temple junction south towards the main markets.",
                "checkpoints": [(17.4980, 78.3680), (17.4940, 78.3685), (17.4912, 78.3610)],
                "tags": ["shortcut", "busy", "wellLit"]
            },
            # --- RDB Coconut Grove, Miyapur segments ---
            {
                "name": "Coconut Grove Main Gate to Clubhouse",
                "description": "Paved straightline walk connecting the main entrance gate to the grand clubhouse.",
                "checkpoints": [(17.5090, 78.3670), (17.5093, 78.3672), (17.5095, 78.3675)],
                "tags": ["shaded", "wellLit", "paved", "flat"]
            },
            {
                "name": "Clubhouse to Swimming Pool Promenade",
                "description": "Scenic quiet path winding along the central lawns from the clubhouse to the swimming pool area.",
                "checkpoints": [(17.5095, 78.3675), (17.5098, 78.3673), (17.5100, 78.3672)],
                "tags": ["scenic", "shaded", "quiet", "paved"]
            },
            {
                "name": "Swimming Pool to Main Gate Shortcut",
                "description": "A direct straightline walkway connecting the swimming pool area back to the main entrance.",
                "checkpoints": [(17.5100, 78.3672), (17.5095, 78.3669), (17.5090, 78.3670)],
                "tags": ["shaded", "quiet", "flat"]
            },
            {
                "name": "Coconut Grove Outer Jogging Track",
                "description": "A continuous boundary loop running path surrounding the entire RDB Coconut Grove society gardens and towers.",
                "checkpoints": [(17.5088, 78.3678), (17.5090, 78.3668), (17.5095, 78.3665), (17.5100, 78.3672), (17.5098, 78.3679), (17.5088, 78.3678)],
                "tags": ["scenic", "running", "shaded", "quiet"]
            },
            {
                "name": "Sports Arena to Eastern Walkway",
                "description": "Pedestrian corridor linking the tennis and basketball sports courts to the eastern residential blocks.",
                "checkpoints": [(17.5098, 78.3679), (17.5093, 78.3679), (17.5088, 78.3678)],
                "tags": ["quiet", "flat", "wellLit"]
            }
        ]

        def get_osrm_snapped_path(checkpoints):
            coords_string = ";".join([f"{lng},{lat}" for lat, lng in checkpoints])
            url = f"https://router.project-osrm.org/route/v1/foot/{coords_string}?overview=full&geometries=geojson"
            try:
                req = urllib.request.Request(
                    url,
                    headers={'User-Agent': 'StitchMaps-Seeding-Agent/1.0'}
                )
                with urllib.request.urlopen(req, timeout=10) as r:
                    res = json.loads(r.read().decode())
                    if res.get("code") == "Ok" and res.get("routes"):
                        coords = res["routes"][0]["geometry"]["coordinates"]
                        return [(lat, lng) for lng, lat in coords]
            except Exception as e:
                print(f"OSRM snapping failed for segment: {e}")
            return checkpoints

        seeded_count = 0
        for s_data in raw_segments:
            # Check duplicate segment
            existing_seg = db.query(Segment).filter(Segment.name == s_data["name"]).first()
            if existing_seg:
                continue

            print(f"Snapping segment '{s_data['name']}' to road network...")
            snapped_checkpoints = get_osrm_snapped_path(s_data["checkpoints"])
            time.sleep(0.3)

            # Convert (lat, lng) to (lng, lat) for WKT
            line_coords = ", ".join([f"{lng} {lat}" for lat, lng in snapped_checkpoints])
            line_wkt = f"LINESTRING({line_coords})"
            
            start_lat, start_lng = snapped_checkpoints[0]
            start_wkt = f"POINT({start_lng} {start_lat})"
            
            end_lat, end_lng = snapped_checkpoints[-1]
            end_wkt = f"POINT({end_lng} {end_lat})"
            
            tag_objs = [get_or_create_tag(t) for t in s_data["tags"]]

            segment = Segment(
                name=s_data["name"],
                description=s_data["description"],
                creator_id=user.id,
                geom=WKTElement(line_wkt, srid=4326),
                start_point=WKTElement(start_wkt, srid=4326),
                end_point=WKTElement(end_wkt, srid=4326),
                checkpoint_count=len(snapped_checkpoints),
                tags=tag_objs
            )
            db.add(segment)
            seeded_count += 1
            
        db.flush()
        if seeded_count > 0:
            print(f"Seeded {seeded_count} new segments.")

        # 4. Seed Stitched Routes if they do not exist
        # Presets - Miyapur Route
        miyapur_route_name = "Metro to Gangaram Lake Stitched Path"
        existing_m_route = db.query(Route).filter(Route.name == miyapur_route_name).first()
        if not existing_m_route:
            seg1 = db.query(Segment).filter(Segment.name == "Miyapur Metro Sidewalk").first()
            seg2 = db.query(Segment).filter(Segment.name == "Gangaram Cheruvu Lakeside").first()
            if seg1 and seg2:
                new_route = Route(
                    name=miyapur_route_name,
                    description="A long stitched pedestrian path from Miyapur Metro station, down the highway sidewalk, to the quiet shores of Gangaram Cheruvu lake.",
                    creator_id=user.id
                )
                db.add(new_route)
                db.flush()
                
                db.add(RouteSegment(route_id=new_route.id, segment_id=seg1.id, order_index=0))
                db.add(RouteSegment(route_id=new_route.id, segment_id=seg2.id, order_index=1))
                print(f"Stitched route '{miyapur_route_name}' seeded successfully.")

        # Presets - Coconut Grove Loop Route
        cg_route_name = "Coconut Grove Grand Loop Walk"
        existing_cg_route = db.query(Route).filter(Route.name == cg_route_name).first()
        if not existing_cg_route:
            cseg1 = db.query(Segment).filter(Segment.name == "Coconut Grove Main Gate to Clubhouse").first()
            cseg2 = db.query(Segment).filter(Segment.name == "Clubhouse to Swimming Pool Promenade").first()
            cseg3 = db.query(Segment).filter(Segment.name == "Swimming Pool to Main Gate Shortcut").first()
            if cseg1 and cseg2 and cseg3:
                new_route = Route(
                    name=cg_route_name,
                    description="A grand tour loop of RDB Coconut Grove starting at the main gate, checking out the clubhouse and pool, and returning via the shortcut.",
                    creator_id=user.id
                )
                db.add(new_route)
                db.flush()
                
                db.add(RouteSegment(route_id=new_route.id, segment_id=cseg1.id, order_index=0))
                db.add(RouteSegment(route_id=new_route.id, segment_id=cseg2.id, order_index=1))
                db.add(RouteSegment(route_id=new_route.id, segment_id=cseg3.id, order_index=2))
                print(f"Stitched route '{cg_route_name}' seeded successfully.")

        db.commit()
        print("Database seeding completed.")
        
    except Exception as e:
        db.rollback()
        print(f"Error during seeding: {e}")
        raise e
    finally:
        db.close()

if __name__ == "__main__":
    seed_data()
