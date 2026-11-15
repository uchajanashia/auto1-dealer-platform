CREATE TABLE site_daily_visitors (
 visit_day DATE PRIMARY KEY,
 visitors BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE site_visitor_dedup (
 visit_day DATE NOT NULL,
 visitor_hash CHAR(64) NOT NULL,
 PRIMARY KEY(visit_day,visitor_hash)
);
