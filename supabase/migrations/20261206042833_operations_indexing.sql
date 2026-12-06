-- Authorization functions evaluate archived state themselves. These indexes can
-- serve authorized list and dashboard queries before evaluating each candidate.
create index records_api_recent on ops.records(org,updated_at desc,id desc);
create index records_api_kind_recent on ops.records(org,kind,updated_at desc,id desc);
