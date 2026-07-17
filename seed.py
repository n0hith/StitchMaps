import uuid
from datetime import datetime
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

        # 3. Define MIT segments & Miyapur segments
        raw_segments = [
            # --- Boston, MIT campus segments ---
            {
                "name": "Infinite Corridor Walk",
                "description": "Walk through the main building corridor, connecting the Dome to Mass Ave. Great for rainy days.",
                "checkpoints": [(42.3592, -71.0931), (42.3595, -71.0938), (42.3598, -71.0945)],
                "tags": ["scenic", "indoor", "flat", "historic"]
            },
            {
                "name": "Mass Ave South Corridor",
                "description": "Main sidewalk path along Mass Ave, connect building 7 to the Student Center.",
                "checkpoints": [(42.3598, -71.0945), (42.3594, -71.0946), (42.3590, -71.0948)],
                "tags": ["busy", "flat", "wellLit"]
            },
            {
                "name": "Killian Lawn Promenade",
                "description": "Scenic lawn walk with full views of the Great Dome, starting from Memorial Drive.",
                "checkpoints": [(42.3579, -71.0925), (42.3585, -71.0928), (42.3592, -71.0931)],
                "tags": ["scenic", "shaded", "quiet"]
            },
            {
                "name": "Charles River Esplanade East",
                "description": "Waterfront walk along Memorial Drive, starting at Harvard Bridge toward Walker Memorial.",
                "checkpoints": [(42.3575, -71.0926), (42.3582, -71.0910), (42.3589, -71.0894)],
                "tags": ["scenic", "windy", "running", "flat"]
            },
            {
                "name": "Walker Memorial to Stata Center",
                "description": "Connect the waterfront student center to the Stata Center along Ames Street.",
                "checkpoints": [(42.3589, -71.0894), (42.3603, -71.0900), (42.3617, -71.0906)],
                "tags": ["shaded", "flat", "architecture"]
            },
            {
                "name": "Stata Crazy Path",
                "description": "Windy path around the architectural marvels of the Ray and Maria Stata Center.",
                "checkpoints": [(42.3617, -71.0906), (42.3612, -71.0897), (42.3621, -71.0877)],
                "tags": ["architecture", "flat", "scenic"]
            },
            {
                "name": "Kendall Station Connector",
                "description": "Short walk through the tech plaza to the Kendall Square MBTA station.",
                "checkpoints": [(42.3621, -71.0877), (42.3624, -71.0869), (42.3624, -71.0861)],
                "tags": ["busy", "wellLit", "subway"]
            },
            {
                "name": "Vassar Street Bike Path",
                "description": "Separate cycle track and pedestrian path along Vassar St, connecting Mass Ave to Stata.",
                "checkpoints": [(42.3598, -71.0945), (42.3611, -71.0919), (42.3617, -71.0906)],
                "tags": ["bikeLane", "flat", "wellLit"]
            },
            {
                "name": "Kresge Oval Green Path",
                "description": "Relaxing lawn walkway next to Kresge Auditorium and the MIT Chapel.",
                "checkpoints": [(42.3590, -71.0948), (42.3584, -71.0953), (42.3580, -71.0957)],
                "tags": ["shaded", "quiet", "scenic"]
            },
            {
                "name": "Amherst Alley Walk",
                "description": "Quiet pathway behind student dorms leading up to the Harvard Bridge entrance.",
                "checkpoints": [(42.3580, -71.0957), (42.3575, -71.0948), (42.3575, -71.0926)],
                "tags": ["quiet", "shaded", "safeAtNight"]
            },
            {
                "name": "Harvard Bridge Crossing",
                "description": "Stunning crossing over the Charles River. Windy but offers the best skyline view of Boston.",
                "checkpoints": [(42.3575, -71.0926), (42.3548, -71.0913), (42.3521, -71.0900)],
                "tags": ["scenic", "windy", "running"]
            },
            {
                "name": "East Campus Courtyard Walk",
                "description": "A quiet shaded courtyard walk between dorm buildings to the Media Lab.",
                "checkpoints": [(42.3589, -71.0894), (42.3596, -71.0886), (42.3603, -71.0877)],
                "tags": ["architecture", "shaded", "quiet"]
            },
            {
                "name": "Kendall Media Lab Shortcut",
                "description": "Sidewalk shortcut past the Media Lab to the Kendall MBTA entrance.",
                "checkpoints": [(42.3603, -71.0877), (42.3614, -71.0869), (42.3624, -71.0861)],
                "tags": ["shaded", "flat", "wellLit"]
            },
            {
                "name": "Vassar North Athletic Walk",
                "description": "Path along the athletic field perimeter leading to West Campus dorms.",
                "checkpoints": [(42.3590, -71.0948), (42.3601, -71.0965), (42.3609, -71.0982)],
                "tags": ["flat", "quiet"]
            },
            {
                "name": "Vassar West Perimeter",
                "description": "Sidewalk run connecting the westmost campus dorms back to Kresge chapel lawn.",
                "checkpoints": [(42.3609, -71.0982), (42.3595, -71.0991), (42.3580, -71.0957)],
                "tags": ["running", "flat", "quiet"]
            },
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
            }
        ]

        seeded_count = 0
        for s_data in raw_segments:
            # Check duplicate segment
            existing_seg = db.query(Segment).filter(Segment.name == s_data["name"]).first()
            if existing_seg:
                continue

            # Convert (lat, lng) to (lng, lat) for WKT
            line_coords = ", ".join([f"{lng} {lat}" for lat, lng in s_data["checkpoints"]])
            line_wkt = f"LINESTRING({line_coords})"
            
            start_lat, start_lng = s_data["checkpoints"][0]
            start_wkt = f"POINT({start_lng} {start_lat})"
            
            end_lat, end_lng = s_data["checkpoints"][-1]
            end_wkt = f"POINT({end_lng} {end_lat})"
            
            tag_objs = [get_or_create_tag(t) for t in s_data["tags"]]

            segment = Segment(
                name=s_data["name"],
                description=s_data["description"],
                creator_id=user.id,
                geom=WKTElement(line_wkt, srid=4326),
                start_point=WKTElement(start_wkt, srid=4326),
                end_point=WKTElement(end_wkt, srid=4326),
                checkpoint_count=len(s_data["checkpoints"]),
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

        # Presets - MIT Route
        mit_route_name = "Infinite Dome to Student Center Loop"
        existing_mit_route = db.query(Route).filter(Route.name == mit_route_name).first()
        if not existing_mit_route:
            mseg1 = db.query(Segment).filter(Segment.name == "Killian Lawn Promenade").first()
            mseg2 = db.query(Segment).filter(Segment.name == "Infinite Corridor Walk").first()
            mseg3 = db.query(Segment).filter(Segment.name == "Mass Ave South Corridor").first()
            if mseg1 and mseg2 and mseg3:
                new_route = Route(
                    name=mit_route_name,
                    description="A wonderful scenic loop passing the Great Lawn, through the Infinite Corridor, and down Mass Ave to the Student Center.",
                    creator_id=user.id
                )
                db.add(new_route)
                db.flush()
                
                db.add(RouteSegment(route_id=new_route.id, segment_id=mseg1.id, order_index=0))
                db.add(RouteSegment(route_id=new_route.id, segment_id=mseg2.id, order_index=1))
                db.add(RouteSegment(route_id=new_route.id, segment_id=mseg3.id, order_index=2))
                print(f"Stitched route '{mit_route_name}' seeded successfully.")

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
