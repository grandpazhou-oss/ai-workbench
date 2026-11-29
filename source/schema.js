const STAGES=['需求','选择','开发测试','试用','上线','跟踪'];
const PATHS=['公司知识库','营业多维分析','AI开发业务工具','面向客户的工具','数据连接层'];
const COLORS=['#1d5fa8','#2f8f6b','#b26a00','#7a4fb5','#b23a48'];
const YN=['是','否'];
const SCHEMA={
 projects:{sheet:'项目',pre:'P',title:'项目',cols:[
  {k:'id',l:'编号'},{k:'name',l:'项目名称',req:1},{k:'dept',l:'业务部门'},{k:'path',l:'路径',t:'sel',o:PATHS},
  {k:'stage',l:'阶段',t:'sel',o:STAGES,req:1},{k:'owner',l:'推进负责人'},{k:'confirmer',l:'业务确认人'},
  {k:'devDays',l:'开发人日',t:'num'},{k:'risk',l:'风险',t:'area'},{k:'note',l:'备注',t:'area'}]},
 milestones:{sheet:'里程碑',pre:'M',title:'里程碑',cols:[
  {k:'id',l:'编号'},{k:'projectId',l:'项目',t:'proj',req:1},{k:'name',l:'里程碑',req:1},
  {k:'planStart',l:'计划开始',t:'date',req:1},{k:'planEnd',l:'计划完成',t:'date',req:1},{k:'actualEnd',l:'实际完成',t:'date'},{k:'owner',l:'负责人'}]},
 timings:{sheet:'计时记录',pre:'T',title:'计时记录',cols:[
  {k:'id',l:'编号'},{k:'projectId',l:'项目',t:'proj',req:1},{k:'kind',l:'类型',t:'sel',o:['基线','试用'],req:1},
  {k:'date',l:'日期',t:'date',req:1},{k:'caseNo',l:'样本编号',req:1},{k:'sub',l:'分项',req:1},
  {k:'minutes',l:'单件时间(分钟)',t:'num',min:0,max:1440},{k:'corrected',l:'需人工修正',t:'sel',o:['是','否','—']},
  {k:'error',l:'有差错',t:'sel',o:YN},{k:'reworkMin',l:'返工时间(分钟)',t:'num',min:0,max:1440},{k:'recorder',l:'记录人'},{k:'note',l:'备注'}]},
 params:{sheet:'判定参数',pre:'',title:'判定参数',cols:[
  {k:'id',l:'项目编号'},{k:'volume',l:'试用期实际件数',t:'num',min:0},{k:'maintHours',l:'新增维护时间(小时)',t:'num',min:0},
  {k:'conservative',l:'保守情形缩短率(%)',t:'num',min:0,max:100},{k:'basic',l:'基本情形缩短率(%)',t:'num',min:0,max:100},
  {k:'majorIncident',l:'发生重大事件',t:'sel',o:YN},{k:'nextStep',l:'下一步建议',t:'area'}]},
 acceptance:{sheet:'验收记录',pre:'A',title:'验收检查点',cols:[
  {k:'id',l:'编号'},{k:'projectId',l:'项目',t:'proj',req:1},{k:'item',l:'验收项',t:'sel',o:['连接','管控','测试证据'],req:1},
  {k:'check',l:'检查点',req:1,t:'area'},{k:'status',l:'状态',t:'sel',o:['未开始','进行中','通过','不通过','不适用'],req:1},{k:'evidence',l:'证据/说明',t:'area'},{k:'date',l:'确认日期',t:'date'}]},
 reviews:{sheet:'评审记录',pre:'V',title:'评审记录',cols:[
  {k:'id',l:'编号'},{k:'date',l:'评审日期',t:'date',req:1},{k:'attendees',l:'出席'},{k:'progress',l:'本期进展',t:'area'},{k:'issues',l:'问题',t:'area'},{k:'decisions',l:'决定事项',t:'area'}]},
 pending:{sheet:'待确认事项',pre:'Q',title:'待确认事项',cols:[
  {k:'id',l:'编号'},{k:'category',l:'类别',req:1},{k:'item',l:'事项',t:'area',req:1},{k:'projectId',l:'关联项目',t:'proj'},
  {k:'owner',l:'确认人'},{k:'due',l:'截止日',t:'date'},{k:'status',l:'状态',t:'sel',o:['未确认','已确认','搁置'],req:1},{k:'result',l:'结论',t:'area'}]},
 requirements:{sheet:'需求池',pre:'R',title:'需求卡',cols:[
  {k:'id',l:'编号'},{k:'name',l:'需求名称',req:1},{k:'dept',l:'部门'},{k:'problem',l:'现行工作与问题',t:'area'},
  {k:'io',l:'输入/输出/使用者',t:'area'},{k:'freq',l:'频次/人员/现行耗时',t:'area'},{k:'rules',l:'规则/例外/人工判断',t:'area'},
  {k:'source',l:'数据来源与系统',t:'area'},{k:'confirmer',l:'业务确认人/试用人'},{k:'priority',l:'优先级',t:'sel',o:['高','中','低','待评估']},
  {k:'status',l:'状态',t:'sel',o:['待评估','已立项','暂缓','不采纳']},{k:'projectId',l:'关联项目',t:'proj'}]},
 apps:{sheet:'应用台账',pre:'L',title:'应用登记',cols:[
  {k:'id',l:'编号'},{k:'name',l:'应用名称',req:1},{k:'version',l:'版本'},{k:'releaseDate',l:'发布日期',t:'date'},
  {k:'source',l:'数据来源'},{k:'access',l:'使用权限'},{k:'owner',l:'负责人'},{k:'extModel',l:'使用外部模型'},
  {k:'sopNo',l:'SOP编号'},{k:'sopVer',l:'SOP版本'},{k:'reviewDate',l:'SOP复审日期',t:'date'},{k:'log',l:'更新与维护记录',t:'area'},{k:'projectId',l:'关联项目',t:'proj'}]},
 costs:{sheet:'费用',pre:'C',title:'费用记录',cols:[
  {k:'id',l:'编号'},{k:'month',l:'月份(YYYY-MM)',req:1,pat:/^\d{4}-(0[1-9]|1[0-2])$/},{k:'projectId',l:'项目',t:'proj'},
  {k:'type',l:'类别',t:'sel',o:['Copilot Credits','外部模型','其他'],req:1},{k:'usage',l:'用量',t:'num',min:0},{k:'unit',l:'用量单位'},
  {k:'amount',l:'金额(元)',t:'num',min:0},{k:'note',l:'备注'}]},
 settings:{sheet:'设置',pre:'',title:'设置',cols:[{k:'id',l:'设置项'},{k:'val',l:'值'},{k:'note',l:'说明'}]}
};
const BASE_COLUMNS=Object.fromEntries(Object.entries(SCHEMA).map(([k,v])=>[k,v.cols.map(c=>c.l)]));
SCHEMA.projects.cols.push(
 {k:'businessOwner',l:'业务负责人'},{k:'techOwner',l:'技术维护人'},{k:'benefitOwner',l:'收益确认人'},
 {k:'nextAction',l:'下一动作',t:'area'},{k:'nextDue',l:'下一动作截止日',t:'date'},
 {k:'scope',l:'业务范围',t:'area'},{k:'version',l:'项目版本'},{k:'activeBatch',l:'当前测量批次',t:'batch'},
 {k:'archived',l:'归档',t:'sel',o:['是','否']});
SCHEMA.timings.cols.push(
 {k:'batchId',l:'测量批次',t:'batch',req:1},{k:'flowVersion',l:'流程版本'},
 {k:'round',l:'测量轮次'},{k:'manual',l:'人工步骤状态',t:'sel',o:['人工','无需人工']});
SCHEMA.params.cols.push(
 {k:'minBaseline',l:'基线最低件数',t:'num',min:1,integer:1},{k:'minTrial',l:'试用最低件数',t:'num',min:1,integer:1},
 {k:'qualityMax',l:'试用差错率上限(%)',t:'num',min:0,max:100},
 {k:'coverageMin',l:'质量评价覆盖率下限(%)',t:'num',min:0,max:100},
 {k:'requiredChecks',l:'必过验收项（逗号分隔）'},
 {k:'representative',l:'代表性已确认',t:'sel',o:YN},{k:'fallback',l:'人工兜底已确认',t:'sel',o:YN},
 {k:'ruleNote',l:'规则说明',t:'area'},{k:'ruleOwner',l:'规则确认人'},
 {k:'ruleDate',l:'规则确认日期',t:'date'},{k:'ruleVersion',l:'规则适用版本'},
 {k:'majorStatus',l:'重大事件处理状态',t:'sel',o:['未关闭','已关闭']},
 {k:'majorClosureBy',l:'重大事件关闭确认人'},{k:'majorClosureDate',l:'重大事件关闭日期',t:'date'},
 {k:'majorClosureEvidence',l:'重大事件关闭依据',t:'area'});
SCHEMA.acceptance.cols.push({k:'confirmer',l:'验收确认人'},{k:'version',l:'适用版本'},{k:'naReason',l:'不适用理由',t:'area'},
 {k:'supersedesId',l:'替代验收编号',t:'ref',table:'acceptance'});
SCHEMA.reviews.cols.push(
 {k:'projectId',l:'关联项目',t:'proj'},{k:'version',l:'项目或应用版本'},
 {k:'decision',l:'人工决定',t:'sel',o:['提交评审','批准上线','不批准','暂缓','撤销批准','其他']},
 {k:'decider',l:'决定人'},{k:'scope',l:'批准范围',t:'area'},
 {k:'conditions',l:'前提条件',t:'area'},{k:'evidence',l:'决定依据',t:'area'},
 {k:'actions',l:'决定待办',t:'area'},{k:'basisFingerprint',l:'登记时条件指纹'},
 {k:'supersedesId',l:'替代决定编号',t:'ref',table:'reviews'});
SCHEMA.pending.cols.push({k:'closedDate',l:'关闭日期',t:'date'},{k:'major',l:'重大问题',t:'sel',o:YN});
SCHEMA.apps.cols.push({k:'scope',l:'适用范围',t:'area'},
 {k:'status',l:'运行状态',t:'sel',o:['试用','运行','暂停','停用','待确认']},
 {k:'rollback',l:'回退说明',t:'area'});
SCHEMA.costs.cols.push({k:'currency',l:'币种'},{k:'amountByCurrency',l:'金额（按币种）',t:'num',min:0},
 {k:'costStatus',l:'费用状态',t:'sel',o:['估算','已确认','待确认']},{k:'dimension',l:'计费维度'});
SCHEMA.batches={sheet:'测量批次',pre:'B',title:'测量批次',cols:[
 {k:'id',l:'编号'},{k:'projectId',l:'项目',t:'proj',req:1},{k:'name',l:'批次名称',req:1},
 {k:'baseStart',l:'基线开始',t:'date'},{k:'baseEnd',l:'基线结束',t:'date'},
 {k:'trialStart',l:'试用开始',t:'date'},{k:'trialEnd',l:'试用结束',t:'date'},
 {k:'baseVersion',l:'基线流程版本'},{k:'trialVersion',l:'试用流程版本'},
 {k:'scope',l:'业务范围',t:'area'},{k:'sampleDef',l:'样本定义',t:'area'},
 {k:'boundary',l:'计时边界',t:'area'},{k:'volumePeriod',l:'业务量对应期间'},
 {k:'volumeStart',l:'业务量期间开始',t:'date'},{k:'volumeEnd',l:'业务量期间结束',t:'date'},
 {k:'volume',l:'期间业务量（件）',t:'num',min:0,integer:1},{k:'opsHours',l:'期间增量运营工时',t:'num',min:0},
 {k:'metricVersion',l:'指标口径版本'},
 {k:'baseSteps',l:'基线必需步骤（逗号分隔）'},{k:'trialSteps',l:'试用必需步骤（逗号分隔）'},
 {k:'rework',l:'返工计时口径',t:'sel',o:['已计入单件时间','未计入单件时间']},
 {k:'verified',l:'口径核验',t:'sel',o:['已确认','待确认']},
 {k:'confirmer',l:'口径确认人'},{k:'confirmDate',l:'口径确认日期',t:'date'},{k:'note',l:'说明',t:'area'},
 {k:'projectVersion',l:'适用项目版本'}]};
SCHEMA.snapshots={sheet:'版本快照',pre:'S',title:'版本快照',cols:[
 {k:'id',l:'片段编号'},{k:'snapshotId',l:'快照编号'},{k:'projectId',l:'项目',t:'proj'},
 {k:'created',l:'生成时间'},{k:'revision',l:'数据修订',t:'num',min:0},
 {k:'asOf',l:'报告截至日',t:'date'},{k:'reason',l:'版本原因',t:'area'},
 {k:'part',l:'片段序号',t:'num',min:1},{k:'parts',l:'片段总数',t:'num',min:1},
 {k:'payload',l:'快照内容片段',t:'area'}]};
SCHEMA.finance={sheet:'财务确认',pre:'F',title:'财务确认节约',cols:[
 {k:'id',l:'编号'},{k:'projectId',l:'项目',t:'proj',req:1},{k:'period',l:'确认期间'},
 {k:'currency',l:'币种'},{k:'amount',l:'财务确认节约',t:'num'},
 {k:'confirmer',l:'财务确认人'},{k:'date',l:'确认日期',t:'date'},
 {k:'evidence',l:'确认依据',t:'area'},{k:'scope',l:'范围',t:'area'}]};

const V11_COLUMNS=Object.fromEntries(Object.entries(SCHEMA).map(([k,v])=>[k,new Set(v.cols.map(c=>c.l))]));
const VALUE_TYPES = ['待确认','效率','质量','产品与服务','数据基础'];
const column = (k,l,opts={}) => ({k,l,...opts});
const reference = (k,l) => column(k,l,{t:'key'});
const requiredReference = (k,l) => column(k,l,{t:'key',req:1});
const tableSchema = (sheet,pre,cols) => ({sheet,pre,title:sheet,cols:[column('id','编号'),...cols]});
SCHEMA.projects.cols.push(column('nextActionOwner','下一动作负责人'),reference('candidateEvaluationId','候选评估'));
SCHEMA.apps.cols.push(reference('currentReleaseId','当前使用发布'),column('dept','适用部门'),column('mode','运行模式'),
  column('support','支持状态'),column('backupOwner','备份维护人'),column('entry','使用入口'),
  column('sourceLocation','源码位置说明'),column('artifactLocation','制品位置说明'));
for (const table of ['acceptance','reviews']) SCHEMA[table].cols.push(column('recordState','登记状态',{t:'sel',o:['草稿','已登记']}),reference('evaluationId','适用评估'));
SCHEMA.acceptance.cols.push(reference('checkpointId','稳定检查点'));
SCHEMA.reviews.cols.push(reference('releaseId','适用发布'));
SCHEMA.checkpoints = tableSchema('检查点','K',[column('projectId','项目',{t:'proj',req:1}),
  column('item','验收项',{t:'sel',o:['连接','管控','测试证据'],req:1}),column('name','检查点名称',{req:1})]);
SCHEMA.evaluations = tableSchema('版本评估','E',[
  column('projectId','项目',{t:'proj',req:1}),column('version','适用流程版本'),column('projectVersion','适用项目版本'),
  column('scope','业务范围',{t:'area'}),reference('batchId','依据测量批次'),
  column('valueType','价值类型',{t:'sel',o:VALUE_TYPES,req:1}),column('tradeoffReason','价值权衡说明',{t:'area'}),column('tradeoffEvidence','权衡证据',{t:'area'}),
  ...SCHEMA.params.cols.filter(c => !['id','volume','maintHours','conservative','basic','nextStep'].includes(c.k))
]);
SCHEMA.evaluationMetrics = tableSchema('评估指标','I',[
  requiredReference('evaluationId','评估编号'),column('name','指标名称',{req:1}),column('unit','单位或判断口径'),
  column('method','判断方式',{t:'sel',o:['至少','至多','等于','人工判定'],req:1}),column('target','目标'),
  column('confirmedBy','目标确认人'),column('confirmedDate','目标确认日期',{t:'date'}),column('targetEvidence','目标确认依据',{t:'area'}),
  column('actual','实际结果'),column('verdict','人工判定结果',{t:'sel',o:['达到','未达到','待确认']}),column('evidence','实际结果证据',{t:'area'})
]);
SCHEMA.releases = tableSchema('应用发布','U',[
  requiredReference('appId','应用编号'),reference('evaluationId','适用评估'),column('version','发布版本',{req:1}),
  column('releaseDate','登记发布日期',{t:'date',req:1}),column('summary','变更摘要',{t:'area'}),
  column('testEvidence','测试引用',{t:'area'}),reference('decisionId','人工决定编号'),
  column('sha256','文件SHA-256',{pat:/^[a-fA-F0-9]{64}$/}),column('buildRef','构建或提交标识'),
  column('artifact','实际制品引用'),reference('legacyAppId','旧发布日期来源应用')
]);
SCHEMA.usageSummaries = tableSchema('使用摘要','US',[
  requiredReference('appId','应用编号'),requiredReference('releaseId','发布编号'),
  column('source','来源',{t:'sel',o:['本机观察','人工摘要'],req:1}),column('sourceKey','来源标识',{req:1,pat:/^[A-Za-z0-9._-]{1,100}$/}),
  column('batchKey','摘要批次',{req:1,pat:/^[A-Za-z0-9._-]{1,100}$/}),
  column('periodStart','开始',{t:'date',req:1}),column('periodEnd','结束',{t:'date',req:1}),
  ...['app_open','task_started','task_completed','task_failed'].map(k => column(k,k,{t:'num',min:0,integer:1}))
]);
