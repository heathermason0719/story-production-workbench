// Audit-only tests compiled against unchanged pinned upstream files in /private/tmp.
package repository

import (
 "encoding/json"
 "errors"
 "fmt"
 "os"
 "path/filepath"
 "testing"
 "time"
 "infinite-canvas/backend/internal/model"
 "gorm.io/driver/sqlite"
 "gorm.io/gorm"
 "gorm.io/gorm/logger"
)
func probeOpen(t *testing.T,path string)*gorm.DB{ t.Helper();d,e:=gorm.Open(sqlite.Open(path),&gorm.Config{Logger:logger.Default.LogMode(logger.Silent)});if e!=nil{t.Fatal(e)};return d }
func probeDB(t *testing.T)(*gorm.DB,string){t.Helper();p:=filepath.Join(t.TempDir(),"synthetic.db");d:=probeOpen(t,p);e:=d.AutoMigrate(&model.Project{},&model.ProjectUnit{},&model.Asset{},&model.AssetVersion{},&model.AssetRepresentation{},&model.CharacterVoiceBinding{},&model.VoiceProfile{},&model.Shot{},&model.ShotRevision{},&model.ShotArtifact{},&model.ShotAssetReference{},&model.WorkflowInstance{},&model.WorkflowStepInstance{},&model.WorkflowStepTask{},&model.ProductionTaskLink{},&model.Task{},&model.Result{});if e!=nil{t.Fatal(e)};return d,p}
func must(t *testing.T,e error){t.Helper();if e!=nil{t.Fatal(e)}}
func probeScenario(t *testing.T)map[string]json.RawMessage{t.Helper();b,e:=os.ReadFile(os.Getenv("FEASIBILITY_SCENARIOS"));must(t,e);var x map[string]json.RawMessage;must(t,json.Unmarshal(b,&x));return x}
func TestFeasibilityB1ContinuityAndScriptOverwrite(t *testing.T){
 d,_:=probeDB(t);r:=New(d);var cfg struct{Episodes int `json:"episodes"`;Old int `json:"old_appearance_through"`};must(t,json.Unmarshal(probeScenario(t)["series"],&cfg));now:=time.Now()
 must(t,d.Create(&model.Project{ID:"p",UserID:"u"}).Error)
 asset:=model.Asset{ID:"hero",UserID:"u",Category:model.AssetCategoryCharacter,PrimaryVersionID:"look-2"};must(t,d.Create(&asset).Error)
 must(t,d.Create(&model.AssetVersion{ID:"look-1",AssetID:"hero",Version:1,DefinitionJSON:`{"coat":"old"}`}).Error)
 must(t,d.Create(&model.AssetVersion{ID:"look-2",AssetID:"hero",Version:2,DefinitionJSON:`{"coat":"new"}`}).Error)
 for n:=1;n<=cfg.Episodes;n++{id:=fmt.Sprintf("ep-%d",n);must(t,r.CreateProjectUnit(&model.ProjectUnit{ID:id,ProjectID:"p",SourceText:"original",Position:n}));must(t,d.Create(&model.Shot{ID:"s-"+id,ProjectID:"p",UnitID:id}).Error);v:="look-2";if n<=cfg.Old{v="look-1"};must(t,r.UpsertShotAssetReference(&model.ShotAssetReference{ID:"ref-"+id,ShotID:"s-"+id,AssetVersionID:v,Role:"character"}))}
 asset.PrimaryVersionID="look-3";must(t,r.SaveCharacterVersion("p",&asset,&model.AssetVersion{ID:"look-3",AssetID:"hero",Version:3,DefinitionJSON:`{"coat":"third"}`,CreatedAt:now},nil,nil))
 var old,current int64;must(t,d.Model(&model.ShotAssetReference{}).Where("asset_version_id = ?","look-1").Count(&old).Error);must(t,d.Model(&model.ShotAssetReference{}).Where("asset_version_id = ?","look-2").Count(&current).Error)
 if old!=int64(cfg.Old)||current!=int64(cfg.Episodes-cfg.Old){t.Fatal("old bindings changed",old,current)}
 unit,e:=r.ProjectUnit("p","ep-12");must(t,e);unit.SourceText="revised";must(t,r.UpdateProjectUnit(unit,true));saved,e:=r.ProjectUnit("p","ep-12");must(t,e);if saved.SourceText!="revised"{t.Fatal("source update not observed")}
 var units int64;must(t,d.Model(&model.ProjectUnit{}).Count(&units).Error);if units!=60{t.Fatal(units)}
 t.Logf("OBS B1: %d episode records; historical appearance refs preserved %d/%d; unit SourceText replaced in same row. General plot-fact/script revision graph is not supplied by this API.",units,old,current)
}
func TestFeasibilityB2VoiceBindingVersions(t *testing.T){
 d,_:=probeDB(t);r:=New(d);must(t,d.Create(&model.Project{ID:"p"}).Error);a:=model.Asset{ID:"hero",UserID:"u",PrimaryVersionID:"look-1"};must(t,d.Create(&a).Error)
 for n:=1;n<=2;n++{v:=fmt.Sprintf("look-%d",n);voice:=fmt.Sprintf("voice-%d",n);must(t,r.CreateVoiceProfile(&model.VoiceProfile{ID:voice,UserID:"u",Provider:"synthetic",VoiceKey:voice}));a.PrimaryVersionID=v;must(t,r.SaveCharacterVersion("p",&a,&model.AssetVersion{ID:v,AssetID:a.ID,Version:n},nil,&model.CharacterVoiceBinding{ID:"binding-"+v,AssetVersionID:v,VoiceProfileID:voice,Instructions:"synthetic direction"}))}
 for n:=1;n<=2;n++{b,e:=r.CharacterVoiceBinding(fmt.Sprintf("look-%d",n));must(t,e);if b.VoiceProfileID!=fmt.Sprintf("voice-%d",n){t.Fatal(b)}}
 t.Log("OBS B2: two immutable character-version bindings retain independent voice identities/instructions; AudioCue-to-source and edit provenance require added domain relations (separate source audit).")
}
func probeWorkflow(t *testing.T,d *gorm.DB)(*model.WorkflowStepInstance,*model.WorkflowInstance){t.Helper();must(t,d.Create(&model.Project{ID:"p"}).Error);i:=&model.WorkflowInstance{ID:"wf",ProjectID:"p",UnitID:"ep"};s:=&model.WorkflowStepInstance{ID:"step",WorkflowInstanceID:"wf",StepKey:"video"};must(t,d.Create(i).Error);must(t,d.Create(s).Error);return s,i}
func TestFeasibilityB3RegistrationPolicy(t *testing.T){for _,selectNew:=range []bool{true,false}{t.Run(fmt.Sprintf("selected_%v",selectNew),func(t *testing.T){
 d,_:=probeDB(t);r:=New(d);s,i:=probeWorkflow(t,d);old:=model.ShotArtifact{ID:"take-1",ProjectID:"p",UnitID:"ep",ShotID:"shot",Type:"video",Version:1,Selected:true,Status:"ready"};must(t,d.Create(&old).Error)
 a:=&model.ShotArtifact{ID:"take-2",ProjectID:"p",UnitID:"ep",ShotID:"shot",TaskID:"task-2",Type:"video",Selected:selectNew,Status:"ready"};must(t,r.RegisterWorkflowTaskOutput(s,nil,i,"p",&model.WorkflowStepTask{ID:"link",WorkflowStepID:s.ID,TaskID:"task-2"},nil,nil,a))
 var rows []model.ShotArtifact;must(t,d.Order("version").Find(&rows).Error);if len(rows)!=2||rows[0].Selected==selectNew||rows[1].Selected!=selectNew{t.Fatal(rows)}
 t.Logf("OBS B3: register Selected=%v retains both takes, old selection=%v/new=%v. true mirrors app writer; false is caller-policy control, not a patched product.",selectNew,rows[0].Selected,rows[1].Selected)
})}}
func TestFeasibilityB3ShotRevisionClearsSelection(t *testing.T){
 d,_:=probeDB(t);r:=New(d);must(t,d.Create(&model.Project{ID:"p"}).Error);shot:=&model.Shot{ID:"shot",ProjectID:"p",UnitID:"ep"};must(t,r.SaveShotWithRevision(shot,&model.ShotRevision{ID:"r1",ShotID:"shot",Dialogue:"line-1"},true));must(t,d.Create(&model.ShotArtifact{ID:"take-1",ShotID:"shot",Type:"video",Version:1,Selected:true,Status:"ready"}).Error)
 must(t,r.SaveShotWithRevision(shot,&model.ShotRevision{ID:"r2",ShotID:"shot",Dialogue:"line-2"},false));var a model.ShotArtifact;must(t,d.First(&a,"id = ?","take-1").Error);if a.Selected||a.Status!="stale"{t.Fatal(a)};var n int64;must(t,d.Model(&model.ShotRevision{}).Count(&n).Error);if n!=2{t.Fatal(n)}
 t.Log("OBS B3-edit: both shot revisions retained; old artifact becomes stale and loses selected flag, so prior adoption needs a separate durable record.")
}
func TestFeasibilityB4PersistentRemoteLease(t *testing.T){
 d,path:=probeDB(t);r:=New(d);var cfg struct{Modalities []string `json:"modalities"`};must(t,json.Unmarshal(probeScenario(t)["tasks"],&cfg))
 for _,kind:=range cfg.Modalities{must(t,d.Create(&model.Task{ID:kind,UserID:"u",Type:kind,Status:model.TaskStatusQueued}).Error);a,e:=r.ClaimNextTask("old",time.Minute);must(t,e);must(t,r.UpdateTaskProviderState(a.ID,"fake-remote-"+kind,"submitted",nil));must(t,d.Model(&model.Task{}).Where("id = ?",a.ID).Update("lease_expires_at",time.Now().Add(-time.Second)).Error);sql,e:=d.DB();must(t,e);must(t,sql.Close());d=probeOpen(t,path);r=New(d);b,e:=r.ClaimNextTask("new",time.Minute);must(t,e);if b==nil||b.ProviderRequestID!="fake-remote-"+kind||b.Attempts!=2{t.Fatal(b)};b.Status=model.TaskStatusSucceeded;must(t,r.SaveTaskCompletion(b,model.TaskStatusRunning,nil))}
 t.Log("OBS B4-restart: image/video/audio task rows retain remote IDs after database reopen and lease reclaim; attempts is an updated counter. Provider query dispatch not executed.")
}
func TestFeasibilityB4CancelLateResult(t *testing.T){
 d,_:=probeDB(t);r:=New(d);must(t,d.Create(&model.Task{ID:"task",UserID:"u",Status:model.TaskStatusQueued}).Error);a,e:=r.ClaimNextTask("worker",time.Minute);must(t,e);now:=time.Now();ok,e:=r.CancelTaskIfStatus("u",a.ID,model.TaskStatusRunning,now,model.TaskCancellationIntent{Source:"user_request",ActorID:"director",RequestedAt:now});must(t,e);if !ok{t.Fatal("not cancelled")};a.Status=model.TaskStatusSucceeded
 e=r.SaveTaskCompletion(a,model.TaskStatusRunning,[]model.Result{{ID:"late",TaskID:a.ID}});if !errors.Is(e,ErrTaskStateConflict){t.Fatal(e)};var n int64;must(t,d.Model(&model.Result{}).Count(&n).Error);saved,e:=r.Task(a.ID);must(t,e);if n!=0||saved.Status!=model.TaskStatusCancelled||saved.CancellationActorID!="director"{t.Fatal(n,saved)}
 t.Log("OBS B4-cancel: CAS preserves cancelled status/actor and rejects late completion; no late Result persisted through this path. Service cancellation handler source explicitly discards generated result.")
}
func TestFeasibilityB4UnknownDiagnostic(t *testing.T){
 d,path:=probeDB(t);diag:=`{"submissionOutcome":"unknown","retryClass":"reconcile"}`;must(t,d.Create(&model.Task{ID:"unknown",UserID:"u",Status:model.TaskStatusFailed,ExecutionDiagnosticJSON:diag}).Error);sql,e:=d.DB();must(t,e);must(t,sql.Close());d=probeOpen(t,path);r:=New(d);a,e:=r.Task("unknown");must(t,e);if a.ExecutionDiagnosticJSON!=diag{t.Fatal(a)};claimed,e:=r.ClaimNextTask("worker",time.Minute);must(t,e);if claimed!=nil{t.Fatal("failed task auto claimed")}
 t.Log("OBS B4-unknown: failed task preserves submission diagnostic and is not auto claimed; real no-receipt reconciliation depends on service/provider/billing path, not verified by this storage check.")
}
