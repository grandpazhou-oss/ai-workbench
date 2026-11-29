const ANALYSIS_SCOPE_LABELS = Object.freeze({ region:'全区', project:'单项目', department:'指定部门', app:'指定应用' });
const ANALYSIS_DRAFT_TYPES = Object.freeze({ risk:'风险复核', action:'协调行动', budget:'预算核查', release:'版本复审', resource:'季度资源建议' });
const ANALYSIS_RESULT_SCHEMA = Object.freeze({
  summary:'定性摘要',
  findings:'[{title,text,evidenceIds,metricIds}]',
  risks:'[{title,text,evidenceIds,metricIds}]',
  recommendations:'[{title,text,evidenceIds,metricIds,draftType}]'
});
function freezeAnalysis(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeAnalysis);
    Object.freeze(value);
  }
  return value;
}
const ANALYSIS_PROJECT = 'name dept stage owner archived';
const ANALYSIS_NEXT = 'nextAction nextDue nextActionOwner';
const ANALYSIS_PENDING = 'projectId category item owner due status major closedDate';
const ANALYSIS_MILESTONE = 'projectId name planStart planEnd actualEnd owner';
const ANALYSIS_BATCH = 'projectId name baseStart baseEnd trialStart trialEnd baseVersion trialVersion volumeStart volumeEnd metricVersion projectVersion verified';
const ANALYSIS_EVAL = 'projectId version projectVersion batchId valueType ruleVersion ruleDate requiredChecks majorIncident majorStatus';
const ANALYSIS_METRIC = 'evaluationId name unit method target actual verdict confirmedDate';
const ANALYSIS_APP = 'projectId name dept version currentReleaseId status owner backupOwner sopVer reviewDate';
const ANALYSIS_RELEASE = 'appId evaluationId decisionId version releaseDate';
const ANALYSIS_ACCEPT = 'projectId evaluationId checkpointId item check version status date supersedesId';
const ANALYSIS_REVIEW = 'projectId evaluationId releaseId decision version date supersedesId';
const ANALYSIS_REGISTRY = freezeAnalysis(Object.fromEntries(Object.entries({
  portfolio_overview:{
    name:'项目组合', short:'进度、阻断与负责人分布', risk:'中', priority:'P0',
    scopes:['region','department'], draftTypes:['risk','action','resource'],
    purpose:'查看现有项目阶段、延期、阻断与责任集中情况。',
    questions:['哪些项目应优先关注？','延期与负责人集中在哪里？'],
    metrics:'阶段、待确认、延期天数、阻断和责任分布',
    fields:{projects:ANALYSIS_PROJECT+' '+ANALYSIS_NEXT+' devDays risk', milestones:ANALYSIS_MILESTONE, pending:ANALYSIS_PENDING},
    limits:['分布依据当前登记，历史窗口不能还原过去的项目阶段。','工程未登记项目依赖关系和人员容量，依赖与资源超负荷均待核验。']
  },
  project_deep_dive:{
    name:'单项目诊断', short:'动作、测量、验收与发布', risk:'中', priority:'P0',
    scopes:['project'], draftTypes:['risk','action','release'],
    purpose:'联读项目进展、证据与版本，定位需要核实的状态矛盾。',
    questions:['当前阻断及下一动作是什么？','阶段、评估、验收与发布是否一致？'],
    metrics:'推进逾期、阶段门、当前测量批次、验收证据与应用版本核验',
    fields:{projects:ANALYSIS_PROJECT+' '+ANALYSIS_NEXT+' businessOwner version candidateEvaluationId activeBatch risk',
      requirements:'projectId name dept status problem', milestones:ANALYSIS_MILESTONE, pending:ANALYSIS_PENDING,
      batches:ANALYSIS_BATCH, evaluations:ANALYSIS_EVAL, evaluationMetrics:ANALYSIS_METRIC,
      acceptance:ANALYSIS_ACCEPT, reviews:ANALYSIS_REVIEW, apps:ANALYSIS_APP, releases:ANALYSIS_RELEASE},
    limits:['阶段、阶段门与历史决定分开列示，结论须回原记录复核。','原始计时明细留在计时台账，只纳入批次与计算结果。']
  },
  quality_acceptance:{
    name:'验收质量', short:'检查点、版本与批准顺序', risk:'高', priority:'P0',
    scopes:['region','project','department'], draftTypes:['risk','action','release'],
    purpose:'复核适用版本的检查点覆盖、证据与更正链。',
    questions:['哪些检查点缺少有效证据？','有无失败待整改或批准顺序待复核？'],
    metrics:'检查点覆盖、通过证据、未通过、批准先后待复核',
    fields:{projects:ANALYSIS_PROJECT+' candidateEvaluationId version', evaluations:ANALYSIS_EVAL,
      checkpoints:'projectId item name', acceptance:ANALYSIS_ACCEPT, reviews:ANALYSIS_REVIEW, releases:ANALYSIS_RELEASE},
    limits:['当前检查点及更正链用于复算；历史窗口控制事实明细。','同日先后无时间戳时须复核，批准仍以正式人工记录及阶段门为准。']
  },
  business_value:{
    name:'业务价值', short:'测量、业务确认与财务确认', risk:'高', priority:'P0',
    scopes:['region','project','department'], draftTypes:['action','resource'],
    purpose:'分开查看效率、质量、产品与服务、数据基础的记录依据。',
    questions:['哪些价值已有可复核的证据？','如何区分工时估算、业务确认和财务确认？'],
    metrics:'有效样本、均值、差错率、净释放估算、指标结果、独立财务确认记录',
    fields:{projects:'name dept candidateEvaluationId activeBatch', batches:ANALYSIS_BATCH, evaluations:ANALYSIS_EVAL,
      evaluationMetrics:ANALYSIS_METRIC, finance:'projectId period currency amount date'},
    limits:['效率按项目当前选定的评估及批次展示。各版本、不同单位和财务记录分别列示，避免重复合计。','产能价值是内部单价估算；财务确认以单独登记为准。']
  },
  cost_budget:{
    name:'费用与预算', short:'币种、期间与已登记金额', risk:'高', priority:'P1',
    scopes:['region','project','department'], draftTypes:['budget','action'],
    purpose:'核查费用记录的金额、币种和分类覆盖。',
    questions:['哪些月份或币种需要核查？','预算、承诺和预测目前有何数据缺口？'],
    metrics:'按月、币种及登记状态分组的已知金额和缺失笔数',
    fields:{projects:'name dept', costs:'projectId month type currency amount amountByCurrency costStatus unit dimension usage'},
    limits:['现有费用状态无法区分预算、实际、承诺和预测，分类及凭证来源待确认。','月份粒度与查询区间相交时列示整月登记，无法按天分摊；不做汇率转换。']
  },
  application_health:{
    name:'应用健康', short:'运行、版本、使用摘要与复审', risk:'高', priority:'P1',
    scopes:['region','project','department','app'], draftTypes:['release','risk','action'],
    purpose:'检查运行版本、SOP、维护责任和使用摘要的覆盖。',
    questions:['哪些运行应用需要复审？','目前有哪些使用摘要和版本记录？'],
    metrics:'运行和复审、缺少维护人、当前发布、SOP覆盖、使用记录逐批次计数',
    fields:{apps:ANALYSIS_APP, releases:ANALYSIS_RELEASE, usageSummaries:'appId releaseId source sourceKey batchKey periodStart periodEnd app_open task_started task_completed task_failed'},
    limits:['使用量来自离线导入的摘要，按应用、发布、来源与批次单列，避免重叠累计。','现有台账无应用故障明细与监控指标，故障情况待核验。']
  },
  strategy_demand:{
    name:'需求与推进路线', short:'需求、部门与立项依据', risk:'中', priority:'P1',
    scopes:['region','project','department'], draftTypes:['resource','action'],
    purpose:'依据登记的优先级和已关联项目路径，梳理需求。',
    questions:['哪些需求已具备讨论优先级的依据？','需求在五条推进路线中如何分布？'],
    metrics:'部门和路线分布、已登记优先级、未关联及信息缺口',
    fields:{requirements:'projectId name dept problem freq priority status', projects:'name dept path'},
    limits:['业务量、价值、难度及依赖缺少独立结构化口径，原登记的频次叙述只供复核。','路线只取关联项目登记值；优先级依据原需求登记，不自动评分或立项。']
  },
  schedule_coordination:{
    name:'排期协同', short:'近期事项与责任分布', risk:'中', priority:'P1',
    scopes:['region','project','department','app'], draftTypes:['action','resource','risk'],
    purpose:'查看未来计划、已过期和无排期事项，协调跟进。',
    questions:['近期有哪些事项需要跟进？','哪些责任人同时承担多个节点？'],
    metrics:'未来截止、待确认、里程碑、SOP复审、逾期和负责人分布',
    fields:{projects:ANALYSIS_PROJECT+' '+ANALYSIS_NEXT, milestones:ANALYSIS_MILESTONE, pending:ANALYSIS_PENDING,
      apps:ANALYSIS_APP, releases:ANALYSIS_RELEASE},
    limits:['计划以管理参考日为锚点，历史事实另按观察窗口展示。','负责人集中度是事项数量；人员容量和独立活动台账未登记。']
  }
}).map(([id,t])=>[id,{id,version:'1.0.0',...t,schema:ANALYSIS_RESULT_SCHEMA,
  evidence:'仅使用本次快照登记的证据编号与程序指标编号；建议至少引用一条原始记录。',
  missing:'空白和不可确认保持未知，实际登记的零保持为零。'}])));

const ANALYSIS_DEFAULT_CONFIG = freezeAnalysis({
  provider:'disabled', supplier:null, endpointId:null, model:null, region:null,
  enabled:false, allowedDataCategories:[], budget:{remaining:null,currency:null},
  maxInputBytes:1572864, maxOutputBytes:65536, timeoutMs:15000
});
const ANALYSIS_MOCK_CONFIG = freezeAnalysis({...ANALYSIS_DEFAULT_CONFIG,provider:'mock',supplier:'本地模拟',enabled:true,
  allowedDataCategories:['project','measurement','quality','cost','application','usage','demand','schedule']});
const ANALYSIS_API_CONTRACT = freezeAnalysis({
  version:1, configured:false, task:['create','get','cancel'],
  create:['datasetId','revision','snapshotDigest','templateId','templateVersion','scope','requestedAt','question','context'],
  state:['待执行','执行中','成功','失败','已取消'],
  response:['taskId','status','snapshotDigest','result','usage','createdAt','completedAt','errorCode'],
  usage:['model','templateVersion','inputTokens','outputTokens','cost','currency','calledAt']
});
