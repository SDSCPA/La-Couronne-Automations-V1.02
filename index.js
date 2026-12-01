require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const {
 Client, GatewayIntentBits, Partials, Events, REST, Routes, SlashCommandBuilder,
 PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder,
 ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
 ChannelType, AttachmentBuilder
} = require('discord.js');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID, DATA_DIR='./data' } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) { console.error('Missing DISCORD_TOKEN, CLIENT_ID, or GUILD_ID.'); process.exit(1); }
const ID = {
 application:'1577186399860301867', promotions:'1577208872064516216', infractions:'1577208757035729028',
 commandLogs:'1577150068950048850', infractionLogs:'1577150953675563088', ticketLogs:'1577219639518437496',
 member:'1577187265623625799', permanentMember:'1577391320731746395', oldJoin:'1577176856954802206', support:'1577180137534001334', lowRankTeam:'1577236811284086879', middleRankTeam:'1577236887700111470', management:'1577179619470221413', terminated:'1577220807560659045', managementExtra:'1577229245325770824'
};
const RANKS = [
 ['Recrue','1577142872233484448'], ['Associé','1577247105246953482'], ['Livreur','1577164645616058369'], ['Soldat','1577165169405198337'],
 ['Tueur à Gages','1577166145876664340'], ['Garde du Corps','1577165287072202864'], ['Lieutenant','1577176861858078782'],
 ['Caporegime','1577167112118739054'], ['Conseiller','1577166578200477696']
];
const rankIds = RANKS.map(x=>x[1]);
const dbDir=path.resolve(DATA_DIR); fs.mkdirSync(dbDir,{recursive:true}); const dbFile=path.join(dbDir,'bot-data.json');
function load(){try{return JSON.parse(fs.readFileSync(dbFile,'utf8'));}catch{return {activity:{},applications:[],tickets:{},ticketCounter:0,infractions:[]};}}
let db=load(); db.activity??={}; db.applications??=[]; db.tickets??={}; db.infractions??=[]; db.ticketCounter??=0;
function save(){fs.writeFileSync(dbFile,JSON.stringify(db,null,2));}
const GOLD=0xD4AF37;
function embed(title,desc){return new EmbedBuilder().setColor(GOLD).setAuthor({name:'LA COURONNE • FAMILY ABOVE ALL'}).setTitle(title).setDescription(desc).setFooter({text:'La Couronne | Official Discord'}).setTimestamp();}
function hasRole(i,id){return Boolean(i.member?.roles?.cache?.has(id));}
function isManagement(i){return hasRole(i,ID.management)||i.memberPermissions?.has(PermissionFlagsBits.Administrator);}
function canReview(i){return isManagement(i)||hasRole(i,ID.support);}
function canManageTicket(i){return isManagement(i)||hasRole(i,ID.support);}
async function channel(id){return id?client.channels.fetch(id).catch(()=>null):null;}
async function log(text,extra={}){const ch=await channel(ID.commandLogs); if(ch?.isTextBased()) await ch.send({embeds:[embed('Command Activity',text)],...extra}).catch(()=>{});}
async function sendTo(id,payload){const ch=await channel(id);if(ch?.isTextBased()) await ch.send(payload).catch(()=>{});}
async function applyRank(member,newId){
 const idx=rankIds.indexOf(newId);
 if(idx<0) throw new Error('The selected rank ID is not configured.');
 await member.guild.roles.fetch();
 const desiredIds=[newId];
 // Team assignments follow rank bands: Recrue/Associé/Livreur, Soldat–Garde du Corps, Lieutenant+.
 if(idx<=2) desiredIds.push(ID.lowRankTeam);
 else if(idx<=5) desiredIds.push(ID.middleRankTeam);
 else desiredIds.push(ID.support);
 if(idx===8) desiredIds.push(ID.management,ID.managementExtra);
 const managedIds=[...new Set([...rankIds,ID.lowRankTeam,ID.middleRankTeam,ID.support,ID.management,ID.managementExtra])];
 const removeIds=managedIds.filter(id=>member.roles.cache.has(id)&&!desiredIds.includes(id));
 const addIds=desiredIds.filter(id=>!member.roles.cache.has(id));
 // Only validate roles this update actually needs to change. Unrelated staff roles
 // must not block a promotion simply because they sit above the bot.
 for(const id of [...new Set([...removeIds,...addIds])]){
  const role=member.guild.roles.cache.get(id);
  if(!role) throw new Error(`Configured role ${id} was not found in this server.`);
  if(!role.editable) throw new Error(`I cannot manage the role \"${role.name}\" (${id}). Move the bot's highest role above it and grant Manage Roles.`);
 }
 if(removeIds.length) await member.roles.remove(removeIds,'La Couronne rank/team update');
 if(addIds.length) await member.roles.add(addIds,'La Couronne rank/team update');
 return member.guild.members.fetch(member.id);
}
async function applicationSubmit(i,type,answers){
 const app={id:`${Date.now()}-${i.user.id}`,userId:i.user.id,username:i.user.username,type,answers,status:'Pending',createdAt:new Date().toISOString()};db.applications.push(app);save();
 const e=embed('Membership Application',`**Applicant:** <@${i.user.id}>\n**Discord:** ${i.user.tag}\n**Status:** Pending\n\n${answers.map((a,n)=>`**${n+1}. ${a.label}**\n${a.value}`).join('\n\n')}`);
 const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`app_accept:${app.id}`).setLabel('Accept').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`app_deny:${app.id}`).setLabel('Deny').setStyle(ButtonStyle.Danger));
 await sendTo(ID.application,{content:`<@&${ID.support}>`,allowedMentions:{roles:[ID.support]},embeds:[e],components:[row]}); await i.reply({content:'Your application has been submitted. Leadership will review it soon.',ephemeral:true});
}
const commands=[
 new SlashCommandBuilder().setName('application').setDescription('Post the membership application panel.').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
 new SlashCommandBuilder().setName('regulations').setDescription('Post the La Couronne regulations menu.').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
 new SlashCommandBuilder().setName('ticket-panel').setDescription('Post the Support and HR ticket panel.').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
 new SlashCommandBuilder().setName('promote').setDescription('Promote a member to a La Couronne rank.').addUserOption(o=>o.setName('member').setDescription('Member').setRequired(true)).addStringOption(o=>o.setName('rank').setDescription('New rank').setRequired(true).addChoices(...RANKS.map(([name,id])=>({name,value:id})))).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(1000)),
 new SlashCommandBuilder().setName('demote').setDescription('Demote a member to a lower La Couronne rank.').addUserOption(o=>o.setName('member').setDescription('Member').setRequired(true)).addStringOption(o=>o.setName('rank').setDescription('New lower rank').setRequired(true).addChoices(...RANKS.map(([name,id])=>({name,value:id})))).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(1000)),
 new SlashCommandBuilder().setName('infraction').setDescription('Issue an official infraction.').addUserOption(o=>o.setName('member').setDescription('Member receiving the infraction').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Infraction type').setRequired(true).addChoices({name:'Warning',value:'Warning'},{name:'Strike',value:'Strike'},{name:'Termination (Management only)',value:'Termination'})).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(1000)).addStringOption(o=>o.setName('appeal').setDescription('Can this be appealed?').setRequired(true).addChoices({name:'Appealable',value:'Appealable'},{name:'Not Appealable',value:'Not Appealable'})),
 new SlashCommandBuilder().setName('announce').setDescription('Post an official announcement.').addStringOption(o=>o.setName('title').setDescription('Title').setRequired(true).setMaxLength(200)).addStringOption(o=>o.setName('message').setDescription('Message').setRequired(true).setMaxLength(3500)).addChannelOption(o=>o.setName('channel').setDescription('Target channel').addChannelTypes(ChannelType.GuildText)),
 new SlashCommandBuilder().setName('timeout').setDescription('Timeout a member.').addUserOption(o=>o.setName('member').setDescription('Member').setRequired(true)).addIntegerOption(o=>o.setName('minutes').setDescription('1 to 40320 minutes').setRequired(true).setMinValue(1).setMaxValue(40320)).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(1000)),
 new SlashCommandBuilder().setName('kick').setDescription('Kick a member.').addUserOption(o=>o.setName('member').setDescription('Member').setRequired(true)).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(1000)),
 new SlashCommandBuilder().setName('ban').setDescription('Ban a member.').addUserOption(o=>o.setName('member').setDescription('Member').setRequired(true)).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(1000)),
 new SlashCommandBuilder().setName('activity').setDescription('View message activity.').addUserOption(o=>o.setName('member').setDescription('Optional member')),
 new SlashCommandBuilder().setName('applications').setDescription('View recent applications.')
].map(c=>c.toJSON());
async function register(){const rest=new REST({version:'10'}).setToken(DISCORD_TOKEN);await rest.put(Routes.applicationGuildCommands(CLIENT_ID,GUILD_ID),{body:commands});console.log('Slash commands registered.');}
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent],partials:[Partials.Channel]});
client.once(Events.ClientReady,c=>console.log(`La Couronne Automations online as ${c.user.tag}`));
client.on(Events.MessageCreate,m=>{if(!m.guild||m.author.bot)return;const k=`${m.guild.id}:${m.author.id}`;db.activity[k]??={messages:0,lastActive:null};db.activity[k].messages++;db.activity[k].lastActive=new Date().toISOString();if(db.activity[k].messages%10===0)save();});
client.on(Events.InteractionCreate,async i=>{try{
 if(i.isChatInputCommand()){
  const n=i.commandName;
  if(['promote','demote','announce','kick','ban','applications'].includes(n)&&!isManagement(i))return i.reply({content:'This command is reserved for Management.',ephemeral:true});
  if(n==='timeout'&&!isManagement(i)&&!hasRole(i,ID.support))return i.reply({content:'Only Support or Management can timeout members.',ephemeral:true});
  if(n==='infraction'&&!isManagement(i)&&!hasRole(i,ID.support))return i.reply({content:'Only Support or Management can issue infractions.',ephemeral:true});
  if(n==='application'){
   const e=embed('Join La Couronne','Submit a membership application to join the family. Our Support Team will review your submission.\n\n**Family Above All.**').addFields({name:'Membership Application',value:'Apply to join La Couronne.'});
   const r=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('apply_member').setLabel('Membership Application').setStyle(ButtonStyle.Primary));await i.channel.send({embeds:[e],components:[r]});await i.reply({content:'Application panel posted.',ephemeral:true});
  } else if(n==='regulations'){
   const menu=new StringSelectMenuBuilder().setCustomId('rules_menu').setPlaceholder('Choose a regulations section').addOptions({label:'General Regulations',value:'general',emoji:'📜'},{label:'ERLC Roleplay Regulations',value:'roleplay',emoji:'🚘'},{label:'Activity & Attendance',value:'activity',emoji:'📅'},{label:'Disciplinary System',value:'discipline',emoji:'⚖️'});await i.channel.send({embeds:[embed('Official Regulations','Select a category to review La Couronne regulations.')],components:[new ActionRowBuilder().addComponents(menu)]});await i.reply({content:'Regulations panel posted.',ephemeral:true});
  } else if(n==='ticket-panel'){
   const menu=new StringSelectMenuBuilder().setCustomId('ticket_type').setPlaceholder('Choose a ticket type').addOptions({label:'Support Ticket',value:'support',description:'General help and member support',emoji:'🎫'},{label:'HR Ticket',value:'hr',description:'Confidential Human Resources matters',emoji:'⚖️'});await i.channel.send({embeds:[embed('La Couronne Support','Need assistance? Select a ticket type below. Support tickets are handled by Support; HR tickets are handled by Management.')],components:[new ActionRowBuilder().addComponents(menu)]});await i.reply({content:'Ticket panel posted.',ephemeral:true});
  } else if(n==='promote'||n==='demote'){
   const u=i.options.getUser('member'),rid=i.options.getString('rank'),reason=i.options.getString('reason'),m=await i.guild.members.fetch(u.id);const target=RANKS.find(x=>x[1]===rid);if(!target)throw Error('Invalid rank.');const old=RANKS.find(x=>m.roles.cache.has(x[1]));if(n==='demote'&&old&&RANKS.findIndex(x=>x[1]===rid)>=RANKS.findIndex(x=>x[1]===old[1]))return i.reply({content:'The selected rank is not lower than the member’s current rank.',ephemeral:true});await applyRank(m,rid);
   const oldName=old?.[0]||'Unranked';const e=embed(n==='promote'?'A New Promotion':'Official Demotion',`**Member:** <@${u.id}>\n**${n==='promote'?'New':'Previous'} rank:** ${n==='promote'?target[0]:oldName}\n**${n==='promote'?'Previous':'New'} rank:** ${n==='promote'?oldName:target[0]}\n**Reason:** ${reason}\n**Authorized by:** ${i.user}\n\nFamily Above All. 👑`);const ping={content:`<@${u.id}>`,allowedMentions:{users:[u.id]}};if(n==='promote')await sendTo(ID.promotions,{...ping,embeds:[e]});else{await sendTo(ID.infractions,{...ping,embeds:[e]});await sendTo(ID.infractionLogs,{...ping,embeds:[e]});}await i.reply({content:`${n==='promote'?'Promoted':'Demoted'} ${u.tag} to ${target[0]}.`,ephemeral:true});await log(`/${n} • ${i.user.tag} • ${u.tag} • ${oldName} → ${target[0]} • ${reason}`);
  } else if(n==='infraction'){
   const u=i.options.getUser('member'),type=i.options.getString('type'),reason=i.options.getString('reason'),appeal=i.options.getString('appeal');if(type==='Termination'&&!isManagement(i))return i.reply({content:'Only Management can issue Termination.',ephemeral:true});const rec={id:Date.now().toString(),userId:u.id,type,reason,appeal,issuer:i.user.id,createdAt:new Date().toISOString()};db.infractions.push(rec);save();if(type==='Termination'){const target=await i.guild.members.fetch(u.id);const removeRoles=target.roles.cache.filter(r=>r.id!==i.guild.id&&r.id!==ID.member).map(r=>r.id);if(removeRoles.length)await target.roles.remove(removeRoles,'Termination infraction');if(!target.roles.cache.has(ID.member))await target.roles.add(ID.member);await target.roles.add(ID.terminated);}const e=embed('Official Infraction',`**Member:** <@${u.id}>\n**Infraction:** ${type}\n**Reason:** ${reason}\n**Appeal Status:** ${appeal}\n**Issued by:** ${i.user}`);const ping={content:`<@${u.id}>`,allowedMentions:{users:[u.id]}};await sendTo(ID.infractions,{...ping,embeds:[e]});await sendTo(ID.infractionLogs,{...ping,embeds:[e]});await i.reply({content:`${type} recorded for ${u.tag}.`,ephemeral:true});await log(`/infraction • ${i.user.tag} • ${u.tag} • ${type} • ${appeal} • ${reason}`);
  } else if(n==='announce'){const ch=i.options.getChannel('channel')||i.channel;await ch.send({embeds:[embed(i.options.getString('title'),i.options.getString('message'))]});await i.reply({content:`Announcement posted in ${ch}.`,ephemeral:true});await log(`/announce • ${i.user.tag} • #${ch.name}`);
  } else if(n==='timeout'||n==='kick'||n==='ban'){const u=i.options.getUser('member'),reason=i.options.getString('reason'),m=await i.guild.members.fetch(u.id);if(n==='timeout')await m.timeout(i.options.getInteger('minutes')*60000,reason);if(n==='kick')await m.kick(reason);if(n==='ban')await i.guild.members.ban(u.id,{reason});await i.reply({content:`${u.tag} ${n==='timeout'?'was timed out':n+'ed'} successfully.`,ephemeral:true});await log(`/${n} • ${i.user.tag} • ${u.tag} • ${reason}`);
  } else if(n==='activity'){const u=i.options.getUser('member')||i.user,a=db.activity[`${i.guild.id}:${u.id}`]||{messages:0,lastActive:null};await i.reply({embeds:[embed('Member Activity',`**Member:** ${u}\n**Messages counted:** ${a.messages}\n**Last active:** ${a.lastActive?`<t:${Math.floor(new Date(a.lastActive).getTime()/1000)}:R>`:'Not recorded'}`)],ephemeral:true});
  } else if(n==='applications'){const latest=db.applications.slice(-10).reverse();await i.reply({embeds:[embed('Latest Applications',latest.length?latest.map(a=>`**${a.type}** • <@${a.userId}> • ${a.status}`).join('\n'):'No applications yet.')],ephemeral:true});}
 }
 if(i.isStringSelectMenu()){
  if(i.customId==='rules_menu'){const pages={general:['General Regulations','Respect all members. No harassment, discrimination, bullying, spam, or unauthorized advertising. Keep private information confidential and follow staff instructions.'],roleplay:['ERLC Roleplay Regulations','Follow the rules of the ERLC server. No exploiting, trolling, or random killing. Keep roleplay realistic and cooperative. Respect all players.'],activity:['Activity & Attendance','Attend events you sign up for. Notify leadership when unavailable. Never fake activity or attendance. Check announcements for schedule changes.'],discipline:['Disciplinary System','Violations may result in a warning, strike, timeout, demotion, suspension, or removal. Appeals should be submitted respectfully to leadership.']};const [t,d]=pages[i.values[0]];return i.reply({embeds:[embed(t,d)],ephemeral:true});}
  if(i.customId==='ticket_type'){const type=i.values[0];const modal=new ModalBuilder().setCustomId(`ticket_reason:${type}`).setTitle(type==='hr'?'HR Ticket':'Support Ticket');modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('How can we help?').setStyle(TextInputStyle.Paragraph).setPlaceholder('Explain the reason for this ticket.').setRequired(true).setMaxLength(1500)));return i.showModal(modal);}
 }
 if(i.isButton()){
  if(i.customId==='apply_member'){const qs=[['roblox','Roblox username'],['timezone','Time zone'],['experience','ERLC experience'],['why','Why join La Couronne?'],['agreement','Do you agree to follow the rules?']];const modal=new ModalBuilder().setCustomId('modal_member').setTitle('Membership Application');for(const [id,label] of qs)modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(800)));return i.showModal(modal);}
  if(i.customId.startsWith('app_accept:')||i.customId.startsWith('app_deny:')){if(!canReview(i))return i.reply({content:'Only Support or Management may review applications.',ephemeral:true});const [act,id]=i.customId.split(':');const a=db.applications.find(x=>x.id===id);if(!a||a.status!=='Pending')return i.reply({content:'This application has already been reviewed or cannot be found.',ephemeral:true});const accepted=act==='app_accept';a.status=accepted?'Accepted':'Denied';a.reviewedBy=i.user.id;a.reviewedAt=new Date().toISOString();if(accepted){const m=await i.guild.members.fetch(a.userId).catch(()=>null);if(m){if(a.type==='membership'){await m.roles.remove(ID.oldJoin).catch(()=>{});await m.roles.add([ID.member,ID.permanentMember,RANKS[0][1],ID.lowRankTeam]);}}}
   save();const upd=EmbedBuilder.from(i.message.embeds[0]).setFooter({text:`Status: ${a.status} • Reviewed by ${i.user.username}`});await i.update({embeds:[upd],components:[]});const user=await client.users.fetch(a.userId).catch(()=>null);if(user)await user.send(`Your La Couronne ${a.type} application has been **${a.status.toLowerCase()}**.`).catch(()=>{});await log(`Application ${a.status} • ${i.user.tag} • applicant ${a.userId} • ${a.type}`);return;}
  if(i.customId.startsWith('ticket_claim:')){const id=i.customId.split(':')[1],t=db.tickets[id];if(!t||!canManageTicket(i))return i.reply({content:'Only Support or Management can claim tickets.',ephemeral:true});if(t.claimedBy)return i.reply({content:`Already claimed by <@${t.claimedBy}>.`,ephemeral:true});t.claimedBy=i.user.id;save();const claimantSlug=i.user.username.toLowerCase().replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,20)||'staff';await i.channel.setName(`${claimantSlug}-${id}`).catch(async err=>{console.error('Failed to rename claimed ticket:',err);});await i.channel.send({embeds:[embed('Ticket Claimed',`This ticket is now being handled by ${i.user}.`)]});await i.reply({content:'Ticket claimed.',ephemeral:true});await log(`Ticket #${id} claimed by ${i.user.tag}`);return;}
  if(i.customId.startsWith('ticket_close:')){const id=i.customId.split(':')[1],t=db.tickets[id];if(!t)return i.reply({content:'Ticket record not found.',ephemeral:true});await i.reply({content:'Closing ticket and preparing transcript…',ephemeral:true});const msgs=await i.channel.messages.fetch({limit:100});const lines=[`La Couronne Ticket Transcript #${id}`,`Type: ${t.type}`,`Opened by: ${t.ownerId}`,`Closed by: ${i.user.tag}`,`Created: ${t.createdAt}`,''];for(const m of [...msgs.values()].sort((a,b)=>a.createdTimestamp-b.createdTimestamp))lines.push(`[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content||'[embed/attachment]'}`);const file=new AttachmentBuilder(Buffer.from(lines.join('\n'),'utf8'),{name:`ticket-${id}-transcript.txt`});await sendTo(ID.ticketLogs,{embeds:[embed(`Ticket #${id} Closed`,`**Type:** ${t.type}\n**Opened by:** <@${t.ownerId}>\n**Closed by:** ${i.user}`)],files:[file]});t.closedAt=new Date().toISOString();t.closedBy=i.user.id;save();await i.channel.delete(`Ticket #${id} closed by ${i.user.tag}`).catch(()=>{});await log(`Ticket #${id} closed by ${i.user.tag}`);return;}
 }
 if(i.isModalSubmit()){
  if(i.customId.startsWith('ticket_reason:')){const type=i.customId.split(':')[1],reason=i.fields.getTextInputValue('reason');db.ticketCounter++;const id=String(db.ticketCounter).padStart(4,'0');const roleId=type==='hr'?ID.management:ID.support;const safe=i.user.username.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,18)||'member';const ch=await i.guild.channels.create({name:`${type}-ticket-${id}-${safe}`,type:ChannelType.GuildText,topic:`La Couronne ${type} ticket #${id} | opener ${i.user.id}`,permissionOverwrites:[{id:i.guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles]},{id:roleId,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages]},{id:ID.management,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages]},...(type==='support'?[{id:ID.support,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages]}]:[])]});db.tickets[id]={id,type,ownerId:i.user.id,reason,createdAt:new Date().toISOString(),channelId:ch.id,claimedBy:null};save();const rows=[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`ticket_claim:${id}`).setLabel('Claim Ticket').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId(`ticket_close:${id}`).setLabel('Close Ticket').setStyle(ButtonStyle.Danger))];await ch.send({content:`<@${i.user.id}> <@&${roleId}>`,allowedMentions:{users:[i.user.id],roles:[roleId]},embeds:[embed(`${type==='hr'?'HR':'Support'} Ticket #${id}`,`**Opened by:** ${i.user}\n**Reason:** ${reason}\n\nA staff member will assist you shortly.`)],components:rows});await i.reply({content:`Your ticket has been created: ${ch}`,ephemeral:true});await log(`Ticket #${id} opened • ${type} • ${i.user.tag} • ${reason}`);return;}
  const qs=[['roblox','Roblox username'],['timezone','Time zone'],['experience','ERLC experience'],['why','Why join La Couronne?'],['agreement','Do you agree to follow the rules?']];const answers=qs.map(([id,label])=>({label,value:i.fields.getTextInputValue(id)}));await applicationSubmit(i,'membership',answers);
 }
 }catch(e){console.error('Interaction failed:',e);const detail=String(e?.message||'Unknown error').slice(0,900);const msg=`Something went wrong: ${detail}`;if(i.isRepliable()){if(i.deferred||i.replied)await i.followUp({content:msg,ephemeral:true}).catch(()=>{});else await i.reply({content:msg,ephemeral:true}).catch(()=>{});}}
});
process.on('SIGINT',()=>{save();process.exit(0)});process.on('SIGTERM',()=>{save();process.exit(0)});
register().catch(e=>{console.error('Command registration failed:',e);process.exitCode=1;});client.login(DISCORD_TOKEN);
