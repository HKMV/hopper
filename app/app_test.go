package main

import (
	"testing"

	"github.com/HKMV/hopper/internal/uitest/board"
	"github.com/HKMV/hopper/internal/uitest/directory"
	"github.com/HKMV/hopper/internal/uitest/editor"
	"github.com/HKMV/hopper/internal/uitest/people"
	"github.com/HKMV/hopper/internal/uitest/pool"
	"github.com/HKMV/hopper/internal/uitest/reports"
	"github.com/HKMV/hopper/internal/uitest/settings"
	"github.com/HKMV/hopper/internal/uitest/shell"
	"github.com/HKMV/hopper/internal/uitest/studio"
	"github.com/HKMV/hopper/internal/uitest/workflow"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// nsgo discovers top-level tests in this package and runs each target in
// its own host. Keep the public names here so -run works on every backend.
func TestMain(m *testing.M) { nsgotest.Main(m) }

// workflow
func TestToolbars(t *testing.T)                     { workflow.Toolbars(t, App, 1180) }
func TestToolbarsTablet(t *testing.T)               { workflow.Toolbars(t, App, 768) }
func TestToolbarsPhone(t *testing.T)                { workflow.Toolbars(t, App, 320) }
func TestWorkflow(t *testing.T)                     { workflow.Lifecycle(t, App) }
func TestPhone(t *testing.T)                        { workflow.Phone(t, App) }
func TestRequestSearchAndPickerReturn(t *testing.T) { workflow.RequestSearchAndPickerReturn(t, App) }
func TestWorkspaceFinderAndInlineEdit(t *testing.T) { workflow.WorkspaceFinderAndInlineEdit(t, App) }
func TestTabletTimelineAndSettingsLookup(t *testing.T) {
	workflow.TabletTimelineAndSettingsLookup(t, App)
}
func TestPickerNewAndFilterUndo(t *testing.T) { workflow.PickerNewAndFilterUndo(t, App) }
func TestWorkflowFooter(t *testing.T)         { workflow.Footer(t, App) }

// shell
func TestCaptureHotKey(t *testing.T)        { shell.CaptureHotKey(t, App) }
func TestTrayClose(t *testing.T)            { shell.TrayClose(t, App) }
func TestSavedCloseAction(t *testing.T)     { shell.SavedCloseAction(t, App) }
func TestWindowShell(t *testing.T)          { shell.Window(t, App) }
func TestAdaptiveNavigation(t *testing.T)   { shell.AdaptiveNavigation(t, App) }
func TestCompactActionLayout(t *testing.T)  { shell.CompactActionLayout(t, App) }
func TestMobileActions(t *testing.T)        { shell.MobileActions(t, App) }
func TestPanelDismissal(t *testing.T)       { shell.PanelDismissal(t, App) }
func TestAccessiblePanel(t *testing.T)      { shell.AccessiblePanel(t, App) }
func TestControlTargets(t *testing.T)       { shell.ControlTargets(t, App, 1180) }
func TestControlTargetsTablet(t *testing.T) { shell.ControlTargets(t, App, 1024) }
func TestControlTargetsPhone(t *testing.T)  { shell.ControlTargets(t, App, 320) }

// pool
func TestPoolActions(t *testing.T)            { pool.Actions(t, App, 820) }
func TestPoolActionsPhone(t *testing.T)       { pool.Actions(t, App, 320) }
func TestTabletPoolActions(t *testing.T)      { pool.TabletActions(t, App) }
func TestAssignmentLoadPhone(t *testing.T)    { pool.AssignmentLoadPhone(t, App) }
func TestAssignmentBatchReview(t *testing.T)  { pool.AssignmentBatchReview(t, App) }
func TestAssignmentNavigation(t *testing.T)   { pool.AssignmentNavigation(t, App) }
func TestPoolContinuityPhone(t *testing.T)    { pool.ContinuityPhone(t, App) }
func TestPoolSavedViewAndScroll(t *testing.T) { pool.SavedViewAndScroll(t, App) }

// board
func TestBoardActions(t *testing.T)             { board.Actions(t, App, 1180) }
func TestBoardActionsPhone(t *testing.T)        { board.Actions(t, App, 320) }
func TestBoardActionsDependencies(t *testing.T) { board.ActionDependencies(t, App) }
func TestBoardInspectAndMove(t *testing.T)      { board.InspectAndMove(t, App) }
func TestBoardFiltersAndDay(t *testing.T)       { board.FiltersAndDay(t, App) }
func TestDisplayModes(t *testing.T)             { board.DisplayModes(t, App) }

// people
func TestPeopleLayoutPhone(t *testing.T)   { people.Layout(t, App, 320, 640) }
func TestPeopleLayoutTablet(t *testing.T)  { people.Layout(t, App, 768, 900) }
func TestPeopleLayoutDesktop(t *testing.T) { people.Layout(t, App, 1380, 820) }
func TestScheduleViews(t *testing.T)       { people.ScheduleViews(t, App, 1180) }
func TestScheduleViewsPhone(t *testing.T)  { people.ScheduleViews(t, App, 320) }
func TestTeamCapacity(t *testing.T)        { people.TeamCapacity(t, App) }
func TestMatrixAssignment(t *testing.T)    { people.MatrixAssignment(t, App) }

// reports
func TestReportPreview(t *testing.T)      { reports.Preview(t, App, 1180) }
func TestReportPreviewPhone(t *testing.T) { reports.Preview(t, App, 320) }
func TestReportAI(t *testing.T)           { reports.AI(t, App, 1180) }
func TestReportAIPhone(t *testing.T)      { reports.AI(t, App, 320) }

// editor
func TestCompactCreate(t *testing.T)                  { editor.CompactCreate(t, App) }
func TestEditorSaveWithSearch(t *testing.T)           { editor.SaveWithSearch(t, App) }
func TestEditorChoices(t *testing.T)                  { editor.Choices(t, App, 1180) }
func TestEditorChoicesPhone(t *testing.T)             { editor.Choices(t, App, 320) }
func TestEditorChoicesPortrait(t *testing.T)          { editor.Choices(t, App, 768) }
func TestEditorChoicesLandscape(t *testing.T)         { editor.Choices(t, App, 1024) }
func TestDrafts(t *testing.T)                         { editor.Drafts(t, App, 1180) }
func TestDraftsPhone(t *testing.T)                    { editor.Drafts(t, App, 320) }
func TestDraftListPositionAndParentOnly(t *testing.T) { editor.DraftListPositionAndParentOnly(t, App) }
func TestDraftIsolation(t *testing.T)                 { editor.DraftIsolation(t, App) }
func TestDraftConflict(t *testing.T)                  { editor.DraftConflict(t, App) }
func TestAdvice(t *testing.T)                         { editor.Advice(t, App, 1180) }
func TestAdvicePhone(t *testing.T)                    { editor.Advice(t, App, 320) }
func TestSplitFlow(t *testing.T)                      { editor.SplitFlow(t, App) }

// studio
func TestStudio(t *testing.T)                 { studio.Workbench(t, App) }
func TestStudioReader(t *testing.T)           { studio.Reader(t, App) }
func TestStudioGeneration(t *testing.T)       { studio.Generation(t, App, false) }
func TestStudioGenerationPhone(t *testing.T)  { studio.Generation(t, App, true) }
func TestStudioMinimized(t *testing.T)        { studio.Minimized(t, App, 320) }
func TestStudioMinimizedTablet(t *testing.T)  { studio.Minimized(t, App, 768) }
func TestStudioMinimizedDesktop(t *testing.T) { studio.Minimized(t, App, 1180) }
func TestStudioHistory(t *testing.T)          { studio.History(t, App, 1180) }
func TestStudioHistoryPhone(t *testing.T)     { studio.History(t, App, 320) }

// directory
func TestDirectory(t *testing.T)               { directory.Maintenance(t, App) }
func TestDirectoryBackProtection(t *testing.T) { directory.BackProtection(t, App) }

// settings
func TestAutomaticUpdates(t *testing.T)        { settings.AutomaticUpdates(t, App) }
func TestAbout(t *testing.T)                   { settings.About(t, App, 1180) }
func TestAboutPhone(t *testing.T)              { settings.About(t, App, 320) }
func TestAboutTablet(t *testing.T)             { settings.About(t, App, 768) }
func TestUpdatePrompt(t *testing.T)            { settings.UpdatePrompt(t, App) }
func TestSettingsGroups(t *testing.T)          { settings.Groups(t, App, 1180) }
func TestSettingsGroupsPhone(t *testing.T)     { settings.Groups(t, App, 320) }
func TestSystemMotionPreference(t *testing.T)  { settings.SystemMotionPreference(t, App) }
func TestTabletSettingsResize(t *testing.T)    { settings.TabletResize(t, App) }
func TestAISettings(t *testing.T)              { settings.AI(t, App) }
func TestAISettingsNarrowDesktop(t *testing.T) { settings.AINarrowDesktop(t, App) }
func TestAIModelDiscovery(t *testing.T)        { settings.AIModelDiscovery(t, App) }
func TestBackupSettings(t *testing.T)          { settings.Backup(t, App, 1180) }
func TestBackupSettingsPhone(t *testing.T)     { settings.Backup(t, App, 320) }
func TestBackupSettingsTablet(t *testing.T)    { settings.Backup(t, App, 768) }
func TestBackupDiffAndRollback(t *testing.T)   { settings.BackupDiffAndRollback(t, App) }
func TestBackupScheduleControls(t *testing.T)  { settings.BackupScheduleControls(t, App) }
func TestBackupFieldSearch(t *testing.T)       { settings.BackupFieldSearch(t, App) }
func TestWebDAVSettingsRoundTrip(t *testing.T) { settings.WebDAVRoundTrip(t, App) }
