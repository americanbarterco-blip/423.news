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

def lead_query_path(cutoff):
 return "rest/v1/claudia_story_leads?status=in.(new,researching)&discovered_at=gte."+urllib.parse.quote(cutoff,safe="")+ "&select=id,title,url,source_name,summary,notes,published&order=discovered_at.desc&limit=1000"

def main():
 base=os.environ.get("SUPABASE_URL","").strip();key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","").strip()
 if not base or not key:print("Queue intake skipped: Supabase secrets unavailable.");return
 cutoff_dt=datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=30)
 cutoff=cutoff_dt.isoformat()
 _,raw=api(base,key,lead_query_path(cutoff))
 leads=json.loads(raw)
 local_leads,excluded=filter_local_candidates(leads,cutoff_dt)
 for lead,reason in excluded:
  notes=(str(lead.get("notes") or "")+"\nCLAUDIA_AUTO_FLAGGED: "+reason+"; excluded before research.")[-2000:]
  try:
   api(base,key,"rest/v1/claudia_story_leads?id=eq."+str(lead["id"]),"PATCH",json.dumps({"status":"dismissed","reviewed_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"notes":notes}).encode(),"return=minimal")
   api(base,key,"rest/v1/claudia_research_tasks?lead_id=eq."+str(lead["id"])+"&status=eq.queued","PATCH",json.dumps({"status":"dismissed","last_error":"Lead excluded before research: "+reason}).encode(),"return=minimal")
   print(f"Excluded non-local lead before research and cancelled queued tasks: {lead.get('title','(untitled)')} ({reason})")
  except Exception as exc:
   print(f"Could not flag non-local lead {lead.get('id','?')}: {type(exc).__name__}: {str(exc)[:200]}")
 existing=fetch_existing_task_lead_ids(base,key,local_leads)
 missing=filter_unqueued(local_leads,existing)
 queued=0;failed=0
 for l in missing:
  task={"lead_id":l["id"],"task_type":"research_lead","title":l["title"],"priority":60,"result":{"lead_url":l["url"],"source":l["source_name"],"summary":l.get("summary","")}}
  try:
   api(base,key,"rest/v1/claudia_research_tasks","POST",json.dumps(task).encode(),"return=minimal")
   queued+=1
  except urllib.error.HTTPError as exc:
   failed+=1
   try:detail=exc.read().decode("utf-8","replace")[:300]
   except Exception:detail="(response body unavailable)"
   # Unique-constraint races are benign; other failures are visible and do not abort intake.
   print(f"Queue insert failed for lead {l.get('id','?')}: HTTP {exc.code}: {detail}")
  except Exception as exc:
   failed+=1
   print(f"Queue insert failed for lead {l.get('id','?')}: {type(exc).__name__}: {str(exc)[:300]}")
 print(f"Queue intake: {len(leads)} leads checked, {len(excluded)} non-local/opinion items excluded, {len(existing)} eligible leads already had tasks, {queued} queued, {failed} failed. No research or publication performed.")
if __name__=="__main__":main()
