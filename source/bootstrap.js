try{draftEnabled=localStorage.getItem('aiwb.draft.enabled')==='1';if(draftEnabled)draftMessage='已启用本机草稿；下一次修改后写入'}catch(e){draftMessage='本机存储不可用，请下载Excel备份'}
// Empty only until the validated browser continuation has been read.
window.__wb={
 resume:Object.freeze({get ready(){return resumeState.ready},get status(){return clone(resumeState)},settled:()=>resumeQueue}),
 workProtectionState,
 get DB(){return clone(DB)},get meta(){return clone(meta)},
 get state(){return {session,savedRev,lastExportRev,saving,canWrite,fileName,sourceHash,dirty:dirty(),draftEnabled,draftMessage,handle:fileHandle}},
 schema:SCHEMA,normalizeData,normalizeMeta,validateMeta,recordProblems,pendingClosed,decisionState,currentAcceptance,emptyDB,newMeta,migrate,validateData,calculate,measures,gate,stageChangeErrors,costGroups,projectFingerprint,coordinationActions,coordinationWeek,
 dataToSheets,sheetsToData,readXlsx,buildXlsx,prepareImport,loadFile,installData,doSave,exportData,markDirty,
 DateService,BusinessCommands,LocalRepository,NavigationService,AnalysisService,DisabledProvider,NoopUsageSink,USAGE_EVENT_CONTRACT,ANALYSIS_RESULT_FIELDS,calendarProjection,calendarFilter,calendarSummaries,calendarRanges,backupValue,prepareBackup,projectSlice,addUsageSummary,runningAssessments,historyIssues,factIssues,
 analysis:Object.freeze({registry:ANALYSIS_REGISTRY,config:ANALYSIS_DEFAULT_CONFIG,mockConfig:ANALYSIS_MOCK_CONFIG,
  build:createAnalysisSnapshot,validate:validateAnalysisResult,resolveEvidence:analysisResolveEvidence,comparable:comparableAnalyses,makeDraft:makeAnalysisDraft,prepareRegistration:prepareAnalysisRegistration,MockProvider}),
 loadSample,newBlank,saveDraft,restoreDraft,snapshotValue,freezeSnapshot,digest
};
initializeNavigation();
render();
resumeStart();
