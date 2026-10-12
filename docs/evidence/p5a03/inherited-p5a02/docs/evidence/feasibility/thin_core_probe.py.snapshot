"""Disposable SQLite semantic sketch + checks. NOT an application/kernel implementation.
No HTTP, provider SDK, UI, auth, pricing, media IO, or general workflow engine.
Run: python3 -B docs/evidence/feasibility/thin_core_probe.py
"""
import json, pathlib, sqlite3, tempfile

class Conflict(Exception): pass

class Sketch:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript('''
        CREATE TABLE IF NOT EXISTS revisions(id TEXT PRIMARY KEY, object_id TEXT, kind TEXT, parent TEXT REFERENCES revisions, payload TEXT);
        CREATE TABLE IF NOT EXISTS edges(src TEXT REFERENCES revisions, dst TEXT REFERENCES revisions, role TEXT, PRIMARY KEY(src,dst,role));
        CREATE TABLE IF NOT EXISTS selection(branch TEXT, object_id TEXT, revision TEXT REFERENCES revisions, locked INTEGER, generation INTEGER, PRIMARY KEY(branch,object_id));
        CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY, branch TEXT, object_id TEXT, old TEXT, new TEXT, reason TEXT);
        CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, target TEXT, input TEXT REFERENCES revisions, modality TEXT);
        CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, job TEXT REFERENCES jobs, state TEXT, remote TEXT, cancelled INTEGER, epoch INTEGER, lease_until INTEGER, result TEXT REFERENCES revisions);
        CREATE TRIGGER IF NOT EXISTS immutable_revision BEFORE UPDATE ON revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
        ''')
    def revise(self, id, obj, kind, payload, parent=None, inputs=()):
        with self.db:
            self.db.execute('INSERT INTO revisions VALUES(?,?,?,?,?)',(id,obj,kind,parent,json.dumps(payload,sort_keys=True)))
            self.db.executemany('INSERT INTO edges VALUES(?,?,?)',[(src,id,role) for src,role in inputs])
    def affected(self, revision):
        return {r[0] for r in self.db.execute('''WITH RECURSIVE affected(id) AS
          (SELECT dst FROM edges WHERE src=? UNION SELECT dst FROM edges JOIN affected ON edges.src=affected.id)
          SELECT id FROM affected''',(revision,))}
    def choose(self, branch, obj, rev, expected, reason, lock=False, allow_locked=False):
        # This trusted test entry point stands in for, and DOES NOT implement, human authentication.
        with self.db:
            row=self.db.execute('SELECT revision,locked,generation FROM selection WHERE branch=? AND object_id=?',(branch,obj)).fetchone()
            if (row[0] if row else None)!=expected or (row and row[1] and not allow_locked): raise Conflict('selection or lock')
            if self.db.execute('SELECT object_id FROM revisions WHERE id=?',(rev,)).fetchone()!=(obj,): raise Conflict('wrong object')
            self.db.execute('INSERT OR REPLACE INTO selection VALUES(?,?,?,?,?)',(branch,obj,rev,int(lock),row[2]+1 if row else 1))
            self.db.execute('INSERT INTO decisions(branch,object_id,old,new,reason) VALUES(?,?,?,?,?)',(branch,obj,expected,rev,reason))
    def selected(self,obj,branch='main'):
        row=self.db.execute('SELECT revision FROM selection WHERE branch=? AND object_id=?',(branch,obj)).fetchone()
        return row[0] if row else None
    def plan(self,job,target,input_rev,modality):
        with self.db:
            self.db.execute('INSERT INTO jobs VALUES(?,?,?,?)',(job,target,input_rev,modality))
            self.db.execute('INSERT INTO attempts VALUES(?,?,?,NULL,0,0,0,NULL)',(job+'-a1',job,'ready'))
    def claim(self,id,now):
        with self.db:
            r=self.db.execute('UPDATE attempts SET state="running",epoch=epoch+1,lease_until=? WHERE id=? AND state IN ("ready","running") AND lease_until<=?',(now+10,id,now))
            if r.rowcount!=1: raise Conflict('cannot claim')
            return self.db.execute('SELECT epoch FROM attempts WHERE id=?',(id,)).fetchone()[0]
    def remote(self,id,remote):
        with self.db:self.db.execute('UPDATE attempts SET remote=? WHERE id=?',(remote,id))
    def lose_receipt(self,id):
        with self.db:self.db.execute('UPDATE attempts SET state="unknown" WHERE id=?',(id,))
    def cancel(self,id):
        with self.db:self.db.execute('UPDATE attempts SET cancelled=1 WHERE id=?',(id,))
    def recovery(self,id):
        state,remote,cancelled=self.db.execute('SELECT state,remote,cancelled FROM attempts WHERE id=?',(id,)).fetchone()
        return 'done' if state=='succeeded' else 'query_remote' if remote else 'needs_reconciliation' if state in ('unknown','running') else 'ready'
    def complete(self,id,epoch,now,result):
        with self.db:
            a=self.db.execute('SELECT state,epoch,lease_until,result,job,cancelled FROM attempts WHERE id=?',(id,)).fetchone()
            if a[3]:return a[3]
            if a[0]!='running' or a[1]!=epoch or a[2]<=now:raise Conflict('stale writer')
            target,input_rev,modality=self.db.execute('SELECT target,input,modality FROM jobs WHERE id=?',(a[4],)).fetchone()
            self.db.execute('INSERT INTO revisions VALUES(?,?,?,NULL,?)',(result,target,'candidate',json.dumps({'modality':modality,'late_after_cancel':bool(a[5])})))
            self.db.execute('INSERT INTO edges VALUES(?,?,?)',(input_rev,result,'execution_input'))
            self.db.execute('UPDATE attempts SET state="succeeded",result=? WHERE id=?',(result,id))
            return result

def main():
    cfg=json.loads(pathlib.Path(__file__).with_name('scenarios.json').read_text())
    observations=[]
    with tempfile.TemporaryDirectory(prefix='thin-core-feasibility-') as temp:
        path=pathlib.Path(temp)/'synthetic.db';c=Sketch(path)
        for id,kind in [('appearance-1','appearance'),('appearance-2','appearance'),('station','location'),('home','location'),('plot-fact','fact')]:c.revise(id,id,kind,{'synthetic':True})
        for n in range(1,cfg['series']['episodes']+1):
            inputs=[('appearance-1' if n<=cfg['series']['old_appearance_through'] else 'appearance-2','appearance'),('station' if n%2 else 'home','location')]
            if cfg['series']['fact_start']<=n<=cfg['series']['fact_end']:inputs.append(('plot-fact','story_fact'))
            c.revise('script-'+str(n),'episode-'+str(n),'script',{'episode':n},inputs=inputs)
            c.revise('shot-'+str(n),'shot-'+str(n),'shot',{},inputs=[('script-'+str(n),'script')])
            c.choose('main','episode-'+str(n),'script-'+str(n),None,'fixture baseline')
        appearance=c.affected('appearance-2');fact=c.affected('plot-fact');station=c.affected('station')
        assert len(appearance)==100 and 'shot-10' not in appearance and 'shot-60' in appearance
        assert len(fact)==10 and len(station)==60
        c.revise('appearance-3','appearance-2','appearance',{'new':True},parent='appearance-2')
        assert c.selected('episode-11')=='script-11' # upstream change reports impact, does not silently rebind
        try:c.db.execute('UPDATE revisions SET payload="overwritten" WHERE id="script-1"');raise AssertionError('mutated')
        except sqlite3.IntegrityError:pass
        observations.append({'scenario':1,'status':'pass','episodes':60,'affected_appearance_scripts_and_shots':len(appearance),'affected_fact_scripts_and_shots':len(fact),'old_baseline_preserved':True})
        c.revise('voice-1','speaker','voice',{'timbre':'synthetic'})
        c.revise('short-script','short','script',{'dialogue':'synthetic line'})
        c.revise('short-shot','short-shot','shot',{},inputs=[('short-script','script')])
        cues=[]
        for role in cfg['short']['audio_roles']:
            id='cue-'+role;cues.append(id);inputs=[('short-script','source')]
            if role in ('dialogue','narration'):inputs.append(('voice-1','voice'))
            c.revise(id,id,'audio_cue',{'role':role,'start_ms':0,'duration_ms':12000},inputs=inputs)
        c.revise('edit-1','edit','edit_plan',{'timebase':cfg['short']['timebase']},inputs=[(x,'clip') for x in cues+['short-shot']])
        assert c.affected('voice-1')=={'cue-dialogue','cue-narration','edit-1'}
        assert 'short-shot' not in c.affected('voice-1')
        observations.append({'scenario':2,'status':'pass','audio_roles':cfg['short']['audio_roles'],'voice_change_reaches_edit_without_invalidating_picture':True})
        for take,parent in [('take-1',None),('take-2',None),('take-3','take-1')]:c.revise(take,'shot-1','candidate',{'modality':'video'},parent=parent,inputs=[('shot-1','input')])
        c.choose('main','shot-1','take-1',None,'human adopts',lock=True)
        assert c.selected('shot-1')=='take-1'
        try:c.choose('main','shot-1','take-2','take-1','replace');raise AssertionError('lock bypass')
        except Conflict:pass
        c.choose('explore','shot-1','take-3',None,'branch')
        c.choose('main','shot-1','take-2','take-1','human unlocks and chooses',allow_locked=True)
        c.choose('main','shot-1','take-1','take-2','human rollback')
        try:c.choose('main','shot-1','take-2','take-2','stale edit');raise AssertionError('lost update')
        except Conflict:pass
        observations.append({'scenario':3,'status':'pass','takes':3,'branch_lock_rollback_and_expected_selection':True})
        for modality in cfg['tasks']['modalities']:
            job='job-'+modality;c.plan(job,'shot-1','shot-1',modality);attempt=job+'-a1';epoch=c.claim(attempt,0);c.remote(attempt,'fake-remote-'+modality)
            c.db.close();c=Sketch(path);assert c.recovery(attempt)=='query_remote'
            c.cancel(attempt);c.complete(attempt,epoch,1,'result-'+modality)
            assert c.complete(attempt,epoch,1,'result-duplicate')=='result-'+modality
            assert c.selected('shot-1')=='take-1'
        c.plan('unknown','shot-1','shot-1','video');c.claim('unknown-a1',0);c.lose_receipt('unknown-a1')
        c.db.close();c=Sketch(path);assert c.recovery('unknown-a1')=='needs_reconciliation'
        try:c.claim('unknown-a1',50);raise AssertionError('blind retry')
        except Conflict:pass
        c.plan('lease','shot-1','shot-1','audio');old=c.claim('lease-a1',0);new=c.claim('lease-a1',11)
        try:c.complete('lease-a1',old,12,'bad');raise AssertionError('old worker accepted')
        except Conflict:pass
        c.complete('lease-a1',new,12,'good');assert c.selected('shot-1')=='take-1'
        observations.append({'scenario':4,'status':'pass','modalities':cfg['tasks']['modalities'],'restart':'closed/reopened SQLite connection','unknown_blocks_resubmit':True,'cancel_late_result_preserves_selection':True,'expired_writer_rejected':True,'duplicate_result_idempotent':True})
        c.db.close()
    print(json.dumps({'route':'A','observations':observations,'limitations':['semantic sketch only','trusted human entry point; no authentication','no real media bytes/providers','no crash-kill or concurrent multiworker test','no budget, outbox delivery, backup, or migration implementation','Python/SQLite experiment does not freeze product stack']},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
