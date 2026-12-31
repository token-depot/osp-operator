'use strict';
const {win32}=require('node:path');
const core=require('./core.cjs'), {need}=core;
const volumeId=/^\\\\\?\\Volume\{[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\}\\$/i;
function valid(v) {
  return v && typeof v.drive==='string' && /^[A-Z]:$/.test(v.drive) &&
     typeof v.volume==='string' && volumeId.test(v.volume);
}
function eligible(v) {
  return valid(v) && v.kind===3 && v.fs==='NTFS' && Number.isSafeInteger(v.free) &&
    v.free>=0 && Number.isSafeInteger(v.size) && v.size>0 && v.size>=v.free;
}
function choose(choice,rows,items) {
  need(valid(choice),'Select a local fixed NTFS drive.');
  const matches=rows.filter(r=>eligible(r)&&r.drive===choice.drive&&
    r.volume.toLowerCase()===choice.volume.toLowerCase());
  need(matches.length===1,'The selected drive changed or is unavailable. Check the drive and try again.');
  const gib=items.reduce((s,i)=>s+(i.role==='node'?100:16),20);
  need(matches[0].free>=gib*2**30,'Allow '+gib+' GiB free on '+choice.drive+' for this selection.');
  return matches[0];
}
function location(name,loc) {
  need(/^osp-(indexer|node)-(mainnet|testnet-10)$/.test(name)&&valid(loc)&&
    typeof loc.tag==='string' && /^[0-9a-f]{24}$/.test(loc.tag) &&
    typeof loc.inode==='string' && /^(?:|[1-9][0-9]{0,19})$/.test(loc.inode),'Invalid data folder record.');
  return win32.join(loc.drive+'\\','TokenDepot-'+name+'-'+loc.tag);
}
function select(choice){
  need(['indexer','both'].includes(choice.product),'Choose Indexer only or Node + Indexer.');
  need(['install','pause','resume','remove'].includes(choice.action),'Unknown operation.');
  if(choice.action==='install')return core.plan(choice);
  return core.products(choice.product).flatMap(role=>core.networks(choice.network).map(id=>({role,id,name:'osp-'+role+'-'+id})));
}
function checkService(item,svc,root){
  return /^osp-(node|indexer)-(mainnet|testnet-10)$/.test(item.name)&&svc?.Name===item.name &&
    svc.PathName==='"'+win32.join(root,'host.exe')+'" '+item.name &&
    svc.StartName?.toLowerCase()==='nt service\\'+item.name;
}
module.exports={eligible,choose,location,select,checkService};
