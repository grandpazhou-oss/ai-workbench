// Produce a personal single-file entry from an existing complete backup.
// The seed is read only when this browser has no continuation workspace yet.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const input=path.resolve(process.argv[2]||path.join(root,'数据/升级前完整备份_当前工作.json'));
const value=JSON.parse(fs.readFileSync(input,'utf8'));
if(value.format!=='AIWB-full-backup'||value.formatVersion!==2||value.meta?.kind!=='正式数据'||!value.analysis)throw new Error('需要含分析记录的正式数据完整备份；数据性质不会被改写');
const html=fs.readFileSync(path.join(root,'AI推进管理工作台_v1.3.1_20261113.html'),'utf8');
const seed=JSON.stringify(value).replaceAll('<','\\u003c');
const boundary='</head><body>';
if(html.split(boundary).length!==2)throw new Error('HTML文档边界不唯一，未生成个人入口');
fs.writeFileSync(path.join(root,'我的AI推进工作台.html'),html.replace(boundary,()=>boundary+'\n<script id="resume-seed" type="application/json">'+seed+'</script>'));
console.log('已构建 我的AI推进工作台.html（内含用户已确认的虚构起始备份）');
