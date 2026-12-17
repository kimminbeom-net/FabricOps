/* FabricOps · 벤더 · 모델 카탈로그: [모델, 종류, OS] (OS가 랩 CLI 방식을 정함) */
'use strict';
const CATALOG=[
 {v:'Cisco',c:'#1ba0d7',s:'Cisco',cat:'네트워크 · 보안',m:[
  ['Catalyst 1000','l2switch','IOS'],['Catalyst 2960-X','l2switch','IOS'],['Catalyst 9200','l2switch','IOS-XE'],['Catalyst 9200L','l2switch','IOS-XE'],['Catalyst 9300','l2switch','IOS-XE'],['Catalyst 9300X','l3switch','IOS-XE'],
  ['Catalyst 3850','l3switch','IOS-XE'],['Catalyst 9400','l3switch','IOS-XE'],['Catalyst 9500','l3switch','IOS-XE'],['Catalyst 9600','l3switch','IOS-XE'],
  ['Nexus 3048','nexus','NX-OS'],['Nexus 93180YC-FX3','nexus','NX-OS'],['Nexus 9336C-FX2','nexus','NX-OS'],['Nexus 9364C','nexus','NX-OS'],['Nexus 9500','nexus','NX-OS'],['Nexus 7000','nexus','NX-OS'],
  ['ISR 1100','router','IOS-XE'],['ISR 4321','router','IOS-XE'],['ISR 4331','router','IOS-XE'],['ISR 4451','router','IOS-XE'],['Catalyst 8200','router','IOS-XE'],['Catalyst 8300','router','IOS-XE'],['Catalyst 8500','router','IOS-XE'],['ASR 1001-X','router','IOS-XE'],['ASR 9000','router','IOS-XR'],
  ['ASA 5506-X','firewall','ASA'],['ASA 5516-X','firewall','ASA'],['Firepower 1010','firewall','FTD'],['Firepower 2130','firewall','FTD'],['Secure Firewall 1200','firewall','FTD'],['Secure Firewall 3100','firewall','FTD'],['Secure Firewall 4200','firewall','FTD'],
  ['Catalyst 9800-L','server','IOS-XE'],['Catalyst 9800-40','server','IOS-XE'],['Catalyst 9120AX','ap','IOS-XE'],['Catalyst 9130AX','ap','IOS-XE'],
  ['ISE SNS-3800','server','ISE'],['FMC 1800','server','FMC'],['UCS C220 M7','server','CIMC'],['UCS C240 M7','server','CIMC']]},
 {v:'Cisco Meraki',c:'#67b346',s:'Meraki',cat:'네트워크 · 보안',m:[
  ['MS120','l2switch','Meraki'],['MS250','l3switch','Meraki'],['MS390','l3switch','Meraki'],['MX67','firewall','Meraki'],['MX85','firewall','Meraki'],['MX105','firewall','Meraki'],['MR46','ap','Meraki'],['MR56','ap','Meraki']]},
 {v:'Juniper',c:'#7cb342',s:'Juniper',cat:'네트워크 · 보안',m:[
  ['EX2300','l2switch','JunOS'],['EX3400','l2switch','JunOS'],['EX4100','l2switch','JunOS'],['EX4300','l3switch','JunOS'],['EX4400','l3switch','JunOS'],['EX4650','l3switch','JunOS'],
  ['QFX5110','l3switch','JunOS'],['QFX5120','l3switch','JunOS'],['QFX5130','l3switch','JunOS'],['QFX5220','l3switch','JunOS'],
  ['MX204','router','JunOS'],['MX304','router','JunOS'],['MX480','router','JunOS'],['MX960','router','JunOS'],['ACX7100','router','JunOS'],
  ['SRX300','firewall','JunOS'],['SRX320','firewall','JunOS'],['SRX345','firewall','JunOS'],['SRX380','firewall','JunOS'],['SRX1500','firewall','JunOS'],['SRX1600','firewall','JunOS'],['SRX2300','firewall','JunOS'],['SRX4600','firewall','JunOS'],
  ['Mist AP34','ap','Mist'],['Mist AP45','ap','Mist']]},
 {v:'Arista',c:'#3949ab',s:'Arista',cat:'네트워크',m:[
  ['710P','l2switch','EOS'],['720XP','l2switch','EOS'],['722XPM','l2switch','EOS'],['7010TX','l3switch','EOS'],['7050X3','l3switch','EOS'],['7060X5','l3switch','EOS'],['7280R3','l3switch','EOS'],['7500R3','l3switch','EOS'],['7800R3','l3switch','EOS'],['CloudVision','server','CVP']]},
 {v:'HPE Aruba',c:'#ff8f00',s:'Aruba',cat:'네트워크',m:[
  ['Aruba 2530','l2switch','ArubaOS-Switch'],['Aruba 2540','l2switch','ArubaOS-Switch'],['Aruba 2930F','l3switch','ArubaOS-Switch'],['Aruba 2930M','l3switch','ArubaOS-Switch'],['Aruba 3810M','l3switch','ArubaOS-Switch'],['Aruba 5400R','l3switch','ArubaOS-Switch'],
  ['Aruba CX 6000','l2switch','AOS-CX'],['Aruba CX 6100','l2switch','AOS-CX'],['Aruba CX 6200F','l2switch','AOS-CX'],['Aruba CX 6300F','l3switch','AOS-CX'],['Aruba CX 6300M','l3switch','AOS-CX'],['Aruba CX 6400','l3switch','AOS-CX'],
  ['Aruba CX 8100','l3switch','AOS-CX'],['Aruba CX 8325','l3switch','AOS-CX'],['Aruba CX 8360','l3switch','AOS-CX'],['Aruba CX 9300','l3switch','AOS-CX'],['Aruba CX 10000','l3switch','AOS-CX'],
  ['Aruba 7010 Gateway','firewall','ArubaOS'],['Aruba 9004 Gateway','firewall','ArubaOS'],['Aruba AP-515','ap','ArubaOS'],['Aruba AP-535','ap','ArubaOS'],['Aruba AP-635','ap','ArubaOS'],['ClearPass','server','ClearPass']]},
 {v:'Fortinet',c:'#e53935',s:'Fortinet',cat:'보안',m:[
  ['FortiGate 40F','firewall','FortiOS'],['FortiGate 60F','firewall','FortiOS'],['FortiGate 70F','firewall','FortiOS'],['FortiGate 80F','firewall','FortiOS'],['FortiGate 100F','firewall','FortiOS'],['FortiGate 200F','firewall','FortiOS'],
  ['FortiGate 400F','firewall','FortiOS'],['FortiGate 600F','firewall','FortiOS'],['FortiGate 900G','firewall','FortiOS'],['FortiGate 1000F','firewall','FortiOS'],['FortiGate 1800F','firewall','FortiOS'],['FortiGate 2600F','firewall','FortiOS'],['FortiGate 3000F','firewall','FortiOS'],['FortiGate 4200F','firewall','FortiOS'],
  ['FortiSwitch 108F','l2switch','FortiSwitchOS'],['FortiSwitch 124F','l2switch','FortiSwitchOS'],['FortiSwitch 148F','l2switch','FortiSwitchOS'],['FortiSwitch 248E','l2switch','FortiSwitchOS'],['FortiSwitch 424E','l2switch','FortiSwitchOS'],['FortiSwitch 448E','l2switch','FortiSwitchOS'],['FortiSwitch 1024E','l3switch','FortiSwitchOS'],
  ['FortiAP 231F','ap','FortiAP'],['FortiAP 431F','ap','FortiAP'],['FortiWeb 1000F','firewall','FortiWeb'],['FortiADC 1000F','l4','FortiADC'],['FortiManager','server','FortiOS'],['FortiAnalyzer','server','FortiOS'],['FortiAuthenticator','server','FortiOS']]},
 {v:'Palo Alto',c:'#00897b',s:'PaloAlto',cat:'보안',m:[
  ['PA-410','firewall','PAN-OS'],['PA-440','firewall','PAN-OS'],['PA-450','firewall','PAN-OS'],['PA-460','firewall','PAN-OS'],['PA-820','firewall','PAN-OS'],['PA-850','firewall','PAN-OS'],['PA-1410','firewall','PAN-OS'],
  ['PA-3220','firewall','PAN-OS'],['PA-3410','firewall','PAN-OS'],['PA-3430','firewall','PAN-OS'],['PA-5220','firewall','PAN-OS'],['PA-5410','firewall','PAN-OS'],['PA-5450','firewall','PAN-OS'],['PA-7050','firewall','PAN-OS'],['Panorama','server','PAN-OS']]},
 {v:'Check Point',c:'#d81b60',s:'CheckPoint',cat:'보안',m:[
  ['Quantum Spark 1600','firewall','Gaia'],['Quantum 3600','firewall','Gaia'],['Quantum 6200','firewall','Gaia'],['Quantum 6600','firewall','Gaia'],['Quantum 7000','firewall','Gaia'],['Quantum 9100','firewall','Gaia'],['Quantum 16000','firewall','Gaia'],['Quantum 26000','firewall','Gaia'],['Quantum 28000','firewall','Gaia'],['Smart-1 600','server','Gaia']]},
 {v:'Sophos',c:'#0061ff',s:'Sophos',cat:'보안',m:[['XGS 87','firewall','SFOS'],['XGS 136','firewall','SFOS'],['XGS 2100','firewall','SFOS'],['XGS 3300','firewall','SFOS'],['XGS 4300','firewall','SFOS']]},
 {v:'SonicWall',c:'#ff6d00',s:'SonicWall',cat:'보안',m:[['TZ270','firewall','SonicOS'],['TZ470','firewall','SonicOS'],['TZ570','firewall','SonicOS'],['NSa 2700','firewall','SonicOS'],['NSa 3700','firewall','SonicOS'],['NSa 4700','firewall','SonicOS']]},
 {v:'F5',c:'#6d4c41',s:'F5',cat:'L4 · ADC',m:[
  ['BIG-IP i2800','l4','TMOS'],['BIG-IP i4800','l4','TMOS'],['BIG-IP i5800','l4','TMOS'],['BIG-IP i7800','l4','TMOS'],['BIG-IP i10800','l4','TMOS'],['BIG-IP r2600','l4','TMOS'],['BIG-IP r4800','l4','TMOS'],['BIG-IP r5900','l4','TMOS'],['VIPRION','l4','TMOS'],['BIG-IQ','server','TMOS']]},
 {v:'Radware',c:'#8e24aa',s:'Radware',cat:'L4 · ADC',m:[
  ['Alteon D-5424S','l4','Alteon OS'],['Alteon D-6300M','l4','Alteon OS'],['Alteon D-8820','l4','Alteon OS'],['DefensePro 6','firewall','DefensePro'],['DefensePro X','firewall','DefensePro']]},
 {v:'NetScaler',c:'#546e7a',s:'NetScaler',cat:'L4 · ADC',m:[['NetScaler MPX 8900','l4','NetScaler'],['NetScaler MPX 15000','l4','NetScaler'],['NetScaler SDX','l4','NetScaler'],['NetScaler VPX','l4','NetScaler']]},
 {v:'A10 Networks',c:'#00a3e0',s:'A10',cat:'L4 · ADC',m:[['Thunder 1040','l4','ACOS'],['Thunder 3350','l4','ACOS'],['Thunder 5840','l4','ACOS']]},
 {v:'Huawei',c:'#c62828',s:'Huawei',cat:'네트워크 · 보안',m:[
  ['S5735-L','l2switch','VRP'],['S5735-S','l2switch','VRP'],['S5731-H','l3switch','VRP'],['S6730-H','l3switch','VRP'],['S12700E','l3switch','VRP'],
  ['CloudEngine 6863','l3switch','VRP'],['CloudEngine 6881','l3switch','VRP'],['CloudEngine 8850','l3switch','VRP'],['CloudEngine 16800','l3switch','VRP'],
  ['AR6120','router','VRP'],['NE40E','router','VRP'],['NE8000','router','VRP'],['USG6525E','firewall','VRP'],['HiSecEngine USG6600E','firewall','VRP'],['AirEngine 6761','ap','VRP'],['AirEngine 9700','server','VRP']]},
 {v:'H3C',c:'#d32f2f',s:'H3C',cat:'네트워크 · 보안',m:[
  ['S5130S-EI','l2switch','Comware'],['S5560X','l3switch','Comware'],['S6520X','l3switch','Comware'],['S6850','l3switch','Comware'],['S10500X','l3switch','Comware'],['S12500','l3switch','Comware'],
  ['MSR3600','router','Comware'],['SR6600','router','Comware'],['SecPath F1000','firewall','Comware'],['SecPath F5000','firewall','Comware'],['WA6638','ap','Comware']]},
 {v:'Ruijie',c:'#e65100',s:'Ruijie',cat:'네트워크',m:[['RG-S2910','l2switch','RGOS'],['RG-S5750','l3switch','RGOS'],['RG-S6510','l3switch','RGOS'],['RG-N18000','l3switch','RGOS'],['RG-RSR77','router','RGOS']]},
 {v:'Extreme',c:'#5e35b1',s:'Extreme',cat:'네트워크',m:[
  ['X440-G2','l2switch','Switch Engine'],['X465','l3switch','Switch Engine'],['X590','l3switch','Switch Engine'],['X695','l3switch','Switch Engine'],['5320','l2switch','Switch Engine'],['5420F','l3switch','Switch Engine'],['5520','l3switch','Switch Engine'],['5720','l3switch','Switch Engine'],['7520','l3switch','Switch Engine'],
  ['VSP 4900','l3switch','Fabric Engine'],['VSP 7400','l3switch','Fabric Engine'],['VSP 8600','l3switch','Fabric Engine']]},
 {v:'Ruckus',c:'#ff8200',s:'Ruckus',cat:'네트워크',m:[['ICX 7150','l2switch','FastIron'],['ICX 7550','l3switch','FastIron'],['ICX 7650','l3switch','FastIron'],['ICX 7850','l3switch','FastIron'],['R750','ap','Ruckus'],['SmartZone 300','server','SmartZone']]},
 {v:'Allied Telesis',c:'#283593',s:'AlliedT',cat:'네트워크',m:[['x230','l2switch','AlliedWare Plus'],['x530','l3switch','AlliedWare Plus'],['x930','l3switch','AlliedWare Plus'],['SBx908 GEN2','l3switch','AlliedWare Plus']]},
 {v:'MikroTik',c:'#293239',s:'MikroTik',cat:'네트워크',m:[
  ['hEX S','router','RouterOS'],['RB5009','router','RouterOS'],['CCR2004','router','RouterOS'],['CCR2116','router','RouterOS'],['CCR2216','router','RouterOS'],['CRS326-24G-2S+','l3switch','RouterOS'],['CRS354','l3switch','RouterOS'],['CRS518','l3switch','RouterOS'],['cAP ax','ap','RouterOS']]},
 {v:'Ubiquiti',c:'#0559c9',s:'Ubiquiti',cat:'네트워크',m:[
  ['EdgeRouter 4','router','EdgeOS'],['EdgeRouter 12','router','EdgeOS'],['EdgeRouter Infinity','router','EdgeOS'],['UniFi Dream Machine Pro','firewall','UniFi'],['UniFi Switch Pro 24','l3switch','UniFi'],['UniFi Switch Enterprise 24','l3switch','UniFi'],['UniFi U6 Pro','ap','UniFi']]},
 {v:'VyOS',c:'#1e88e5',s:'VyOS',cat:'네트워크',m:[['VyOS','router','VyOS']]},
 {v:'Nokia',c:'#124191',s:'Nokia',cat:'네트워크',m:[['7750 SR-1','router','SR OS'],['7250 IXR-e','router','SR OS']]},
 {v:'Dell',c:'#607d8b',s:'Dell',cat:'서버 · 스위치',m:[
  ['PowerSwitch N3248TE','l3switch','OS6'],['PowerSwitch S3248T-ON','l3switch','OS10'],['PowerSwitch S4148F-ON','l3switch','OS10'],['PowerSwitch S5248F-ON','l3switch','OS10'],['PowerSwitch S5296F-ON','l3switch','OS10'],['PowerSwitch Z9264F-ON','l3switch','OS10'],
  ['PowerEdge R660','server','iDRAC'],['PowerEdge R760','server','iDRAC'],['PowerEdge R570','server','iDRAC'],['PowerEdge R670','server','iDRAC'],['PowerEdge R770','server','iDRAC']]},
 {v:'HPE',c:'#01a982',s:'HPE',cat:'서버',m:[['ProLiant DL20 Gen11','server','iLO'],['ProLiant DL360 Gen11','server','iLO'],['ProLiant DL380 Gen11','server','iLO'],['ProLiant DL560 Gen11','server','iLO']]},
 {v:'Lenovo',c:'#d84315',s:'Lenovo',cat:'서버',m:[['ThinkSystem SR630 V3','server','XCC'],['ThinkSystem SR650 V3','server','XCC'],['ThinkSystem SR665 V3','server','XCC']]},
 {v:'다산네트웍스',c:'#00897b',s:'DASAN',cat:'국산',m:[['V2724GT','l2switch','DASAN NOS'],['V2724XG','l2switch','DASAN NOS'],['V6848XG','l3switch','DASAN NOS']]},
 {v:'SECUI',c:'#0d47a1',s:'SECUI',cat:'국산',m:[['SECUI MF2','firewall','SECUI OS'],['SECUI BLUEMAX NGF','firewall','SECUI OS']]},
 {v:'AhnLab',c:'#1976d2',s:'AhnLab',cat:'국산',m:[['AhnLab TrusGuard','firewall','TrusGuard'],['AhnLab XTG','firewall','TrusGuard']]},
 {v:'WINS',c:'#2e7d32',s:'WINS',cat:'국산',m:[['SNIPER ONE','firewall','SNIPER'],['SNIPER IPS','firewall','SNIPER'],['SNIPER DDX','firewall','SNIPER']]},
 {v:'Piolink',c:'#00acc1',s:'Piolink',cat:'국산',m:[['PAS-K','l4','PAS-K'],['WEBFRONT-K','firewall','WEBFRONT-K'],['TiFRONT','l2switch','TiFRONT']]},
 {v:'한드림넷',c:'#3f51b5',s:'Handream',cat:'국산',m:[['SubGATE','l2switch','SubGATE']]},
 {v:'Genians',c:'#43a047',s:'Genians',cat:'국산',m:[['Genian NAC','server','Genian']]}
];
for(const x of CATALOG)VENDORS[x.v]={c:x.c,s:x.s};
const catModel=(v,m)=>CATALOG.find(x=>x.v===v)?.m.find(y=>y[0]===m);
const txtOn=hex=>{const n=parseInt(hex.slice(1),16),r=n>>16,g=n>>8&255,b=n&255;return (r*299+g*587+b*114)/1000>150?'#111':'#fff'};

/* OS별 자주 쓰는 명령 (콘솔 버튼) */
const QC_EXTRA={
 'IOS':['show version','show ip interface brief','show interfaces status','show logging | last 20','show processes cpu sorted'],
 'IOS-XR':['show version','show ipv4 interface brief','show route summary','show bgp summary','show processes cpu','show logging last 20'],
 'Comware':['display version','display interface brief','display ip routing-table','display cpu-usage','display irf','display logbuffer reverse'],
 'RouterOS':['/system resource print','/interface print','/ip address print','/ip route print','/routing ospf neighbor print','/log print'],
 'EdgeOS':['show version','show interfaces','show ip route','show ip ospf neighbor','show log tail 20'],
 'VyOS':['show version','show interfaces','show ip route','show ip ospf neighbor','show log tail 20'],
 'OS6':['show version','show interfaces status all','show ip interface','show ip route','show logging'],
 'FastIron':['show version','show interfaces brief','show ip route','show stack','show cpu','show logging'],
 'AlliedWare Plus':['show version','show interface brief','show ip route','show cpu','show log'],
 'RGOS':['show version','show ip interface brief','show interfaces status','show ip route','show cpu','show logging'],
 'DASAN NOS':['show version','show ip interface brief','show port status','show ip route','show cpuload','show logging'],
 'Fabric Engine':['show sys software','show interfaces gigabitEthernet','show ip route','show isis adjacencies','show logging file tail'],
 'FortiSwitchOS':['get system status','get switch interface','diagnose switch physical-ports summary','get router info routing-table all'],
 'SFOS':['system diagnostics show version-info','show network interfaces','show routing table'],
 'SonicOS':['show version','show interfaces','show routing','show status'],
 'ACOS':['show version','show interfaces brief','show slb virtual-server','show cpu'],
 'SR OS':['show version','show router interface','show router route-table','show router bgp summary','show log log-id 99'],
 'JunOS':['show version','show interfaces terse','show chassis alarms','show route summary','show bgp summary','show ospf neighbor','show system processes extensive | match PID|CPU','show log messages | last 20'],
 'EOS':['show version','show interfaces status','show ip interface brief','show mlag','show bgp evpn summary','show processes top once','show logging last 20'],
 'FortiOS':['get system status','get system performance status','get system interface physical','get router info routing-table all','diagnose sys ha status','execute log display'],
 'PAN-OS':['show system info','show interface all','show high-availability state','show routing route','show session info','show system resources'],
 'Gaia':['show version all','show interfaces all','cphaprob state','fw stat','cpstat os -f cpu','show route'],
 'TMOS':['show sys version','show net interface','show cm failover-status','show ltm virtual','show sys cpu','show sys log ltm'],
 'VRP':['display version','display interface brief','display ip routing-table','display cpu-usage','display alarm active','display logbuffer'],
 'OS10':['show version','show interface status','show ip interface brief','show vlt 1','show logging log-file'],
 'ArubaOS-Switch':['show version','show interfaces brief','show ip route','show system','show logging -r'],
 'ASA':['show version','show failover','show interface ip brief','show conn count','show cpu usage','show route'],
 'Switch Engine':['show version','show ports no-refresh','show iproute','show log'],
 'NetScaler':['show ns version','show ns ip','show lb vserver','show ha node','stat system'],
 'iDRAC':['racadm getsysinfo','racadm getsel','racadm get System.Power'],
 'iLO':['show /system1','show /system1/log1'],
 'SECUI OS':['show version','show interface','show session count','show route'],
 'TrusGuard':['show version','show interface','show session','show route'],
 'PAS-K':['show version','show slb','show interface'],
 'SNIPER':['show version','show interface','show status']};
