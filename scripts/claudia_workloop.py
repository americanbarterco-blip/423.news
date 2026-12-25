#!/usr/bin/env python3
"""Idempotent lead-to-task queue intake. Does not conduct research or publish."""
import datetime, json, os, urllib.parse, urllib.request, urllib.error
from email.utils import parsedate_to_datetime
try:
 from scripts.claudia_draft_writer import classify_content, outside_coverage_reason
except (ModuleNotFoundError, ImportError):
 from claudia_draft_writer import classify_content, outside_coverage_reason

def api(base,key,path,method="GET",body=None,prefer=None):
 h={"apikey":key,"Authorization":"Bearer "+key}
 if body is not None:h["Content-Type"]="application/json"
 if prefer:h["Prefer"]=prefer
 req=urllib.request.Request(base.rstrip("/")+"/"+path,data=body,headers=h,method=method)
 with urllib.request.urlopen(req,timeout=30) as r:return r.status,r.read().decode()

def filter_unqueued(leads,existing_ids):
 """Return only leads without an existing research_lead task, preserving order."""
 seen=set(existing_ids);out=[]
 for lead in leads:
  lead_id=lead.get("id")
  if lead_id and lead_id not in seen:
   seen.add(lead_id);out.append(lead)
 return out

def source_age_reason(lead,cutoff):
 raw=str(lead.get("published") or "").strip()
 if not raw:return ""
 try:
  published=parsedate_to_datetime(raw)
 except (TypeError,ValueError,OverflowError):
  try:published=datetime.datetime.fromisoformat(raw.replace("Z","+00:00"))
  except (TypeError,ValueError,OverflowError):return ""
 try:
  if published.tzinfo is None:published=published.replace(tzinfo=datetime.timezone.utc)
  if published < cutoff:
   age=max(0,int((datetime.datetime.now(datetime.timezone.utc)-published).total_seconds()/86400))
   return f"source publication date is {age} days old (maximum allowed for current coverage: 30 days)"
 except (TypeError,ValueError,OverflowError):
  return ""
 return ""

def filter_local_candidates(leads,cutoff=None):
 """Keep only geographically verified, current leads; exclude syndicated national and stale items."""
 eligible=[];excluded=[]
 for lead in leads:
  reason=outside_coverage_reason(lead,classify_content(lead))
  if not reason and cutoff is not None:reason=source_age_reason(lead,cutoff)
  if reason:excluded.append((lead,reason))
  else:eligible.append(lead)
 return eligible,excluded
def fetch_existing_task_lead_ids(base,key,leads):
 ids=[l.get("id") for l in leads if l.get("id")]
 existing=set()
 # Keep REST URLs bounded; PostgREST accepts the UUID list as an in-filter.
 for start in range(0,len(ids),100):
  batch=ids[start:start+100]
  if not batch:continue
  path="rest/v1/claudia_research_tasks?select=lead_id&lead_id=in.("+",".join(batch)+")&task_type=eq.research_lead"
  _,raw=api(base,key,path)
  existing.update(row.get("lead_id") for row in json.loads(raw) if row.get("lead_id"))
 return existing

def is_conflict_error(exc):
 return (isinstance(exc,urllib.error.HTTPError) and exc.code==409) or "HTTP 409" in str(exc)

def chunks(items,size=100):
 for start in range(0,len(items),size):
  yield items[start:start+size]

def lead_query_path(cutoff,offset=0,limit=1000):
 return ("rest/v1/claudia_story_leads?status=in.(new,researching)&discovered_at=gte."
  +urllib.parse.quote(cutoff,safe="")
  +"&select=id,title,url,source_name,summary,notes,published"
  +"&order=discovered_at.desc,id.asc&limit="+str(int(limit))+"&offset="+str(int(offset)))

def fetch_recent_leads(base,key,cutoff,page_size=1000,max_pages=50):
 """Read every recent active lead page; never silently ignore rows after page 1."""
 leads=[]
 for page in range(max_pages):
  _,raw=api(base,key,lead_query_path(cutoff,offset=page*page_size,limit=page_size))
  batch=json.loads(raw)
  leads.extend(batch)
  if len(batch)<page_size:
   print(f"Queue intake loaded {len(leads)} active leads across {page+1} page(s).")
   return leads
 print(f"Queue intake reached its {max_pages}-page safety limit; {len(leads)} leads loaded.")
 return leads

def main():
 base=os.environ.get("SUPABASE_URL","").strip();key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","").strip()
 if not base or not key:print("Queue intake skipped: Supabase secrets unavailable.");return
 cutoff_dt=datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=30)
 cutoff=cutoff_dt.isoformat()
 leads=fetch_recent_leads(base,key,cutoff)
 local_leads,excluded=filter_local_candidates(leads,cutoff_dt)
 excluded_ids=[lead["id"] for lead,reason in excluded if lead.get("id")]
 now_iso=datetime.datetime.now(datetime.timezone.utc).isoformat()
 # Bulk-dismiss in bounded groups; one request per group avoids thousands of REST calls.
 for batch in chunks(excluded_ids):
  ids="("+",".join(batch)+")"
  try:
   api(base,key,"rest/v1/claudia_story_leads?id=in."+ids,"PATCH",json.dumps({"status":"dismissed","reviewed_at":now_iso}).encode(),"return=minimal")
   api(base,key,"rest/v1/claudia_research_tasks?lead_id=in."+ids+"&status=in.(queued,in_progress)","PATCH",json.dumps({"status":"dismissed","last_error":"Lead excluded before research by 423 locality/source freshness policy."}).encode(),"return=minimal")
  except Exception as exc:
   print(f"Bulk exclusion update failed for {len(batch)} leads: {type(exc).__name__}: {str(exc)[:300]}")
 for lead,reason in excluded:
  print(f"Excluded before research: {lead.get('title','(untitled)')} ({reason})")
 existing=fetch_existing_task_lead_ids(base,key,local_leads)
 missing=filter_unqueued(local_leads,existing)
 missing_with_url=[l for l in missing if l.get("id") and l.get("url")]
 task_rows=[{"lead_id":l["id"],"task_type":"research_lead","title":l["title"],"priority":60,"result":{"lead_url":l["url"],"source":l.get("source_name") or "Unknown source","summary":l.get("summary") or ""}} for l in missing_with_url]
 queued=0;failed=0;ignored=len(local_leads)-len(missing);no_url=len(missing)-len(missing_with_url)
 # Prefetch existing task IDs so the partial unique index is never hit in the normal path.
 # Insert only missing rows in batches; recover a concurrent 409 by rechecking that batch.
 for offset in range(0,len(task_rows),250):
  batch=task_rows[offset:offset+250]
  try:
   api(base,key,"rest/v1/claudia_research_tasks","POST",json.dumps(batch).encode(),"return=minimal")
   queued+=len(batch)
  except Exception as exc:
   if is_conflict_error(exc):
    lead_batch=missing_with_url[offset:offset+250]
    refreshed=fetch_existing_task_lead_ids(base,key,lead_batch)
    retry_leads=filter_unqueued(lead_batch,refreshed)
    retry_rows=[{"lead_id":l["id"],"task_type":"research_lead","title":l["title"],"priority":60,"result":{"lead_url":l["url"],"source":l.get("source_name") or "Unknown source","summary":l.get("summary") or ""}} for l in retry_leads if l.get("id") and l.get("url")]
    ignored+=len(lead_batch)-len(retry_leads)
    if retry_rows:
     try:
      api(base,key,"rest/v1/claudia_research_tasks","POST",json.dumps(retry_rows).encode(),"return=minimal")
      queued+=len(retry_rows)
     except Exception as retry_exc:
      failed+=len(retry_rows);print(f"Queue retry failed for {len(retry_rows)} leads: {type(retry_exc).__name__}: {str(retry_exc)[:300]}")
   else:
    failed+=len(batch);print(f"Bulk queue insert failed for {len(batch)} leads: {type(exc).__name__}: {str(exc)[:300]}")
 print(f"Queue intake: {len(leads)} leads checked, {len(excluded)} non-local/opinion items excluded, {ignored} existing tasks ignored, {no_url} eligible leads missing URLs, {queued} queued, {failed} failed. No research or publication performed.")
if __name__=="__main__":main()
