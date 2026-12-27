"""제조사별 상태 출력 예시. 실제 장비의 모양을 보고 직접 줄여 만든 것이며, 이름 · 시리얼 · 값은 모두 지어낸 것입니다. test_checkup.py 가 씁니다."""
ENV = {
'ios-c3850':('ios','''Switch   FAN     Speed   State   Airflow direction
---------------------------------------------------
  1       1     5120     OK     Front to Back
  1       2     5120     FAULTY     Front to Back
FAN PS-1 is OK
FAN PS-2 is NOT PRESENT
Switch 1: SYSTEM TEMPERATURE is OK
Inlet Temperature Value: 31 Degree Celsius
Temperature State: GREEN
Yellow Threshold : 46 Degree Celsius
Red Threshold    : 56 Degree Celsius
SW  PID                 Serial#     Status           Sys Pwr  PoE Pwr  Watts
--  ------------------  ----------  ---------------  -------  -------  -----
1A  PWR-C1-350WAC       DCB1         OK              Good     Good     350
1B  Not Present'''),
'ios-2960':('ios','''FAN is OK
TEMPERATURE is OK
Temperature Value: 40 Degree Celsius
Temperature State: GREEN
Yellow Threshold : 65 Degree Celsius
Red Threshold    : 75 Degree Celsius
POWER is OK
RPS is NOT PRESENT'''),
'ios-isr4k':('ios','''Sensor List:  Environmental Monitoring
 Sensor           Location          State             Reading
 Vin              P0                Normal            229 V AC
 Iin              P0                Normal            0 A
 Temp: Temp 1     P0                Normal            24 Celsius
 RPM: fan0        P0                Normal            3600 RPM
 Temp: Inlet 1    R0                Normal            26 Celsius
 P: pwr           P0                Normal            50 Watts'''),
'ios-isrg2':('ios','''SYSTEM POWER SUPPLY STATUS
==========================
 Internal power supply type: AC
 Internal power supply 12V Output status: Normal
 External/Redundant power supply is absent

SYSTEM FAN STATUS
=================
 Fan 1 OK, Low speed setting
 Fan 2 OK, Low speed setting

SYSTEM TEMPERATURE STATUS
=========================
 Intake Left temperature: 24 Celsius, Normal
 CPU temperature: 55 Celsius, Normal'''),
'asa':('asa','''Cooling Fans:
-----------------------------------
 Chassis Fans:
 --------------------------------
   Cooling Fan 1: 8192 RPM - OK
   Cooling Fan 2: 8192 RPM - OK
Power Supplies:
-----------------------------------
 Power Supply Unit Redundancy: LOST
   Temperature:
   --------------------------------
     Left Slot (PS0): 26 C - OK 
     Right Slot (PS1): 27 C - OK 
   Left Slot (PS0): Present/Power Input OK
   Right Slot (PS1): Failure Detected
Temperature:
-----------------------------------
 Processors:
   Processor 1: 32.0 C - OK'''),
'junos':('junos','''Class Item                           Status     Measurement
Temp  FPC 0 CPU                      OK         45 degrees C / 113 degrees F
      FPC 0 EX-PFE1                  OK         49 degrees C / 120 degrees F
Fans  FPC 0 Fan 1                    OK         Spinning at normal speed
      FPC 0 Fan 2                    Check      
Power FPC 0 Power Supply 0           OK         
      FPC 0 Power Supply 1           Absent'''),
}

MORE = {'cx':('aoscx',dict(env_p='''               Product  Serial            PSU           Input  Input   Output  Wattage
Mbr/PSU        Number   Number            Status        Type   Voltage Voltage Maximum
-------------------------------------------------------------------------------------
1/1            JL086A   CN80KBC0XX        OK            AC     220     54      680
1/2            JL086A   CN80KBC0YY        Input Fault   AC     0       0       680''',
env_f='''Fan information
---------------------------------------------------------------------------
Mbr/Tray/Fan   Product  Serial Number   Speed   Direction       Status    RPM
               Name
---------------------------------------------------------------------------
1/1/1          N/A      N/A             slow    front-to-back   ok        4500
1/1/2          N/A      N/A             slow    front-to-back   fault     0''',
env_t='''Temperature information
------------------------------------------------------------------------------
                                       Current
Mbr/Slot-Sensor  Module Type           temperature     Status     Fan-state
------------------------------------------------------------------------------
1/1-PHY-01-08    line-card-module      41.00 C         normal     slow''')),
'h3c':('comware',dict(env_p=''' Slot 1:
 PowerID State    Mode   Current(A)  Voltage(V)  Power(W)
 1       Normal   AC     --          --          --
 2       Absent   --     --          --          --''',env_f=''' Slot 1:
 Fan 1:
 State    : Normal
 Airflow Direction: Port-to-power
 Fan 2:
 State    : FanDirectionFault''',env_t=''' System temperature information (degree centigrade):
 --------------------------------------------------------------------
 Slot  Sensor    Temperature LowerLimit Warning-UpperLimit Alarm-UpperLimit
 1     hotspot 1 38          0          80                 97''',mem='''Memory statistics are measured in KB:
Slot 1:
             Total      Used      Free    Shared   Buffers    Cached   FreeRatio
Mem:       1012796    445424    567372         0       396    121556       56.0%
-/+ Buffers/Cache:    323472    689324''',cpu='''Slot 1 CPU 0 CPU usage:
       5% in last 5 seconds
       4% in last 1 minute
       6% in last 5 minutes''')),
'hw':('vrp',dict(env='''S5735-L24P4X-A's Device status:
Slot Sub  Type                   Online    Power    Register     Status   Role
-------------------------------------------------------------------------------
0    -    S5735-L24P4X-A         Present   PowerOn  Registered   Normal   Master''',env_p=''' ------------------------------------------------------------
 Slot    PowerID  Online   Mode   State      Power(W)
 ------------------------------------------------------------
 0       PWR1     Present  AC     Supply     180.00
 0       PWR2     Present  DC     NotSupply  180.00''',env_f=''' Slot  FanID   Online    Status    Speed     Mode     Airflow
 0     1       Present   Normal    45%       AUTO     Side-to-Back
 0     2       Present   Abnormal  0%       AUTO     Side-to-Back''',env_t=''' Slot  Card  Sensor Status    Current(C) Lower(C) Lower    Upper(C) Upper
 0     NA    NA     Normal    47         0        0        62       62''',cpu='''CPU Usage Stat. Cycle: 60 (Second)
CPU Usage            : 11% Max: 97%
CPU utilization for five seconds: 11%: one minute: 12%: five minutes: 13%''',mem=''' System Total Memory Is: 1048576 Kbytes
 Total Memory Used Is: 412345 Kbytes
 Memory Using Percentage Is: 39%''')),
'forti':('fortios',dict(cpu='''CPU states: 1% user 0% system 0% nice 99% idle 0% iowait 0% irq 0% softirq
Memory: 2061108k total, 812432k used (39.4%), 989000k free (48.0%), 259676k freeable (12.6%)
Uptime: 45 days,  3 hours,  5 minutes''',env=''' 1 +3.3V              alarm=0  value=3.29  threshold_status=0
 2 Fan 1              alarm=0  value=5000  threshold_status=0
 3 PS2 Status         alarm=1
 4 CPU Core 0         alarm=0  value=45  threshold_status=0''')),
'jre':('junos',dict(re='''Routing Engine status:
  Slot 0:
    Current state                  Master
    Temperature                 45 degrees C / 113 degrees F
    Memory utilization          52 percent
    5 sec CPU utilization:
      User                      10 percent
      Idle                      80 percent
    1 min CPU utilization:
      Idle                      85 percent
    5 min CPU utilization:
      User                       6 percent
      Idle                      88 percent''',alarm='''2 alarms currently active
Alarm time               Class  Description
2026-12-01 01:02:03 KST  Major  FPC 0 PEM 1 is not powered
2026-12-01 01:02:03 KST  Minor  Rescue configuration is not set''',alarm2='No alarms currently active',disk='''Filesystem              Size       Used      Avail  Capacity   Mounted on
/dev/da0s1a             184M       140M        29M       83%  /
devfs                   1.0K       1.0K         0B      100%  /dev
/dev/da0s3e             123M        118M       104M       96%  /var''')),
'asa2':('asa',dict(cpu='CPU utilization for 5 seconds = 12%; 1 minute: 10%; 5 minutes: 9%',mem='''Free memory:        1234567890 bytes (57%)
Used memory:         912345678 bytes (43%)
-------------     ------------------
Total memory:       2146913568 bytes (100%)''')),
'nx':('nxos',dict(cpu='CPU utilization for five seconds: 15%/1%; one minute: 12%; five minutes: 10%',mem='''Load average:   1 minute: 0.45   5 minutes: 0.40   15 minutes: 0.36
Processes   :   512 total, 2 running
CPU states  :   1.50% user,   1.25% kernel,   97.25% idle
Memory usage:   24632432K total,   7654321K used,   16978111K free
Current memory status: OK''')),
}
