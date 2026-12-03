copy profile (email, password_hash, display_name, created_at) from 'data/profile.csv' delimiter ',' csv header;
copy location (building_name, spot_details) from 'data/location.csv' delimiter ',' csv header;
copy tag (tag_name) from 'data/tag.csv' delimiter ',' csv header;
copy post (author_id, location_id, title, description, status, created_at, expires_at) from 'data/post.csv' delimiter ',' csv header;
copy post_tags from 'data/post_tags.csv' delimiter ',' csv header;
copy likes from 'data/likes.csv' delimiter ',' csv header;
copy follows from 'data/follows.csv' delimiter ',' csv header;
copy comment (post_id, author_id, body, created_at) from 'data/comment.csv' delimiter ',' csv header;
copy gone_reports from 'data/gone_reports.csv' delimiter ',' csv header;
