import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRegionalStopTimes,parseRegionalStopNames,findRegionalDirectJourneys,parseRegionalServiceMetadata,filterRegionalActiveRailTrips,filterRegionalActiveTrips,resolveRegionalCancellationIdentity,buildCompleteRegionalCancellationIndex} from './commutevue-regional-static-gtfs.js';
test('builds stop sequence sorted by GTFS stop_sequence',()=>{
 const map=parseRegionalStopTimes('trip_id,stop_id,stop_sequence\nt1,StockholmCity,3\nt1,Jordbro,1\nt1,Handen,2\n');
 assert.deepEqual(map.get('t1'),['Jordbro','Handen','StockholmCity']);
});
test('accepts BOM and quoted CSV fields',()=>{
 const map=parseRegionalStopTimes('\uFEFFstop_sequence,stop_id,trip_id\n1,"Jordbro, platform",t1\n2,StockholmCity,t1');
 assert.deepEqual(map.get('t1'),['Jordbro, platform','StockholmCity']);
});
test('rejects duplicate stop sequence',()=>assert.throws(()=>parseRegionalStopTimes('trip_id,stop_id,stop_sequence\nt1,J,1\nt1,C,1')));
test('rejects missing required columns',()=>assert.throws(()=>parseRegionalStopTimes('trip_id,stop_id\nt1,J')));
test('rejects row cap overflow',()=>assert.throws(()=>parseRegionalStopTimes('trip_id,stop_id,stop_sequence\nt1,J,1\nt1,C,2',{maxRows:1})));

test('accepts a larger regional stop_times dataset within bounded limits',()=>{
 const rows=['trip_id,stop_id,stop_sequence'];
 for(let i=0;i<500001;i++)rows.push('t'+Math.floor(i/10)+',s'+(i%10)+','+(i%10+1));
 const map=parseRegionalStopTimes(rows.join('\n'));
 assert.equal(map.size,50001);
});
test('rejects unsafe row and trip limits',()=>{
 const csv='trip_id,stop_id,stop_sequence\nt1,J,1';
 assert.throws(()=>parseRegionalStopTimes(csv,{maxRows:5000001}));
 assert.throws(()=>parseRegionalStopTimes(csv,{maxTrips:250001}));
});

test('matches Jordbro and Stockholm City stops and returns GTFS IDs',()=>{
 const rows='stop_id,stop_name,location_type,parent_station\n100,Jordbro,1,\n200,Stockholm City,1,\n300,Handen,1,\n';
 assert.deepEqual(parseRegionalStopNames(rows),[
  {stopId:'100',stopName:'Jordbro',parentStation:'',locationType:'1'},
  {stopId:'200',stopName:'Stockholm City',parentStation:'',locationType:'1'}
 ]);
});


test('matches direct ordered Jordbro to Stockholm City trips via platform IDs',()=>{
 const stops=[
  {stopId:'J',stopName:'Jordbro',locationType:'1',parentStation:''},
  {stopId:'J1',stopName:'Jordbro',locationType:'0',parentStation:'J'},
  {stopId:'JB',stopName:'Jordbro centrum Bussar',locationType:'2',parentStation:'J'},
  {stopId:'C',stopName:'Stockholm City',locationType:'1',parentStation:''},
  {stopId:'C1',stopName:'Stockholm City',locationType:'0',parentStation:'C'},
  {stopId:'S',stopName:'Södra Jordbrovägen',locationType:'1',parentStation:''}
 ];
 const trips=new Map([['direct',['J1','H','C1']],['reverse',['C1','H','J1']],['bus',['JB','H','C1']]]);
 assert.deepEqual(findRegionalDirectJourneys(trips,stops),{
  originName:'Jordbro',destinationName:'Stockholm City',originStopIdCount:2,destinationStopIdCount:2,
  matchingTripCount:1,examples:[{tripId:'direct',originStopId:'J1',destinationStopId:'C1',originSequence:1,destinationSequence:3,departureTime:null,arrivalTime:null}]
 });
});

test('retains scheduled departure and arrival times when requested',()=>{
 const csv='trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,08:01:00,08:02:00,J1,1\nt1,08:25:00,08:25:00,C1,9\n';
 const map=parseRegionalStopTimes(csv,{includeTimes:true});
 assert.deepEqual(map.get('t1'),[
  {stop:'J1',arrivalTime:'08:01:00',departureTime:'08:02:00',sequence:1},
  {stop:'C1',arrivalTime:'08:25:00',departureTime:'08:25:00',sequence:9}
 ]);
});

test('filters direct trips to active rail service on the selected date',()=>{
 const metadata=parseRegionalServiceMetadata({
  tripsCsv:'route_id,service_id,trip_id\nr1,sat,t1\nr1,off,t2\nr2,sat,t3\n',
  routesCsv:'route_id,route_type\nr1,2\nr2,3\n',
  calendarCsv:'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nsat,0,0,0,0,0,1,0,20260101,20261231\noff,0,0,0,0,0,0,0,20260101,20261231\n',
  calendarDatesCsv:'service_id,date,exception_type\noff,20261121,1\nsat,20261121,2\n'
 });
 const trips=new Map([['t1',['J','C']],['t2',['J','C']],['t3',['J','C']]]);
 const result=filterRegionalActiveRailTrips(trips,metadata,'20261121');
 assert.deepEqual([...result.trips.keys()],['t2']);
 assert.equal(result.nonRailTripCount,1);
 assert.equal(result.inactiveTripCount,1);
 assert.equal(result.missingMetadataTripCount,0);
});
test('rejects malformed service date and missing trip metadata',()=>{
 const metadata=parseRegionalServiceMetadata({tripsCsv:'trip_id,route_id,service_id\nt1,r1,s1\n',routesCsv:'route_id,route_type\nr1,2\n'});
 assert.throws(()=>filterRegionalActiveRailTrips(new Map(),metadata,'2026-11-21'));
 assert.throws(()=>filterRegionalActiveRailTrips(new Map(),metadata,'20260230'));
});

test('parses regional service calendar metadata with CRLF line endings',()=>{
 const metadata=parseRegionalServiceMetadata({
  tripsCsv:'trip_id,route_id,service_id\r\nt1,r1,s1\r\n',
  routesCsv:'route_id,route_type\r\nr1,2\r\n',
  calendarCsv:'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\r\ns1,0,0,0,0,0,1,0,20260101,20261231\r\n',
  calendarDatesCsv:'service_id,date,exception_type\r\ns1,20261121,2\r\n'
 });
 const result=filterRegionalActiveRailTrips(new Map([['t1',['J','C']]]),metadata,'20261121');
 assert.equal(result.trips.size,0);
 assert.equal(result.inactiveTripCount,1);
});

test('multimodal active trips retain buses, trains, ferries and extended GTFS route types',()=>{
 const metadata=parseRegionalServiceMetadata({
  tripsCsv:'trip_id,route_id,service_id\ntbus,rbus,s1\ntrail,rrail,s1\ntferry,rferry,s1\next,rext,s1\noff,rbus,s2\n',
  routesCsv:'route_id,route_type\nrbus,3\nrrail,2\nrferry,4\nrext,109\n',
  calendarCsv:'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\ns1,0,0,0,0,0,1,0,20260101,20261231\ns2,0,0,0,0,0,0,0,20260101,20261231\n'
 });
 const trips=new Map(['tbus','trail','tferry','ext','off'].map(k=>[k,['A','B']]));
 const all=filterRegionalActiveTrips(trips,metadata,'20261121');
 assert.deepEqual([...all.trips.keys()],['tbus','trail','tferry','ext']);
 assert.deepEqual(all.activeByType,{'2':1,'3':1,'4':1,'109':1});
 const onlyBus=filterRegionalActiveTrips(trips,metadata,'20261121',{routeTypes:new Set([3])});
 assert.deepEqual([...onlyBus.trips.keys()],['tbus']);
 assert.equal(onlyBus.excludedRouteTypeTripCount,3);
});

test('retains route number and terminal trip headsign from GTFS metadata',()=>{
 const metadata=parseRegionalServiceMetadata({
  tripsCsv:'trip_id,route_id,service_id,trip_headsign,trip_short_name\nt1,r1,s1,Bålsta,\nt2,r1,s1,Kungsängen,\n',
  routesCsv:'route_id,route_type,route_short_name,route_long_name\nr1,2,43,Stockholm commuter rail\n'
 });
 assert.equal(metadata.tripById.get('t1').tripHeadsign,'Bålsta');
 assert.equal(metadata.tripById.get('t2').tripHeadsign,'Kungsängen');
 assert.deepEqual(metadata.routeDetails.get('r1'),{routeShortName:'43',routeLongName:'Stockholm commuter rail'});
});

test('resolves verified final-stop names by exact GTFS stop ID without guessing from line number',()=>{
 const rows='stop_id,stop_name,location_type,parent_station\nJ,Jordbro,1,\nC,Stockholm City,1,\nB1,Bålsta,0,B\nK1,Kungsängen,0,K\nX1,Other terminus,0,X\n';
 const names=parseRegionalStopNames(rows,{matchTerms:[],matchStopIds:['B1','K1']});
 assert.deepEqual(names.map(s=>[s.stopId,s.stopName]),[['B1','Bålsta'],['K1','Kungsängen']]);
 assert.deepEqual(parseRegionalStopNames(rows,{matchTerms:[],matchStopIds:['not-present']}),[]);
});

test('alternate cancellation identity requires complete unique non-frequency service-day evidence',()=>{
 const descriptor={routeId:'fixture-route',directionId:0,startDate:'20261219',startTime:'25:15:00'};
 const active={serviceDate:descriptor.startDate,trips:new Map(),tripMetadata:new Map()};
 const add=(id,directionId=0,departureTime='25:15:00',routeId='fixture-route')=>{
  active.trips.set(id,[{departureTime}]);
  active.tripMetadata.set(id,{routeId,directionId});
 };
 const options={complete:true,frequencyTripIds:new Set()};
 add('fixture-trip');add('reverse',1);add('other-time',0,'25:16:00');add('other-route',0,'25:15:00','other');
 assert.equal(resolveRegionalCancellationIdentity(descriptor,active,options),'fixture-trip');
 assert.equal(resolveRegionalCancellationIdentity(descriptor,active),null);
 assert.equal(resolveRegionalCancellationIdentity(descriptor,active,{complete:true}),null);
 assert.equal(resolveRegionalCancellationIdentity({...descriptor,startDate:'20261220'},active,options),null);
 assert.equal(resolveRegionalCancellationIdentity({...descriptor,directionId:null},active,options),null);
 assert.equal(resolveRegionalCancellationIdentity(descriptor,active,{...options,frequencyTripIds:new Set(['fixture-trip'])}),null);
 add('duplicate');
 assert.equal(resolveRegionalCancellationIdentity(descriptor,active,options),null);
 active.trips.delete('duplicate');active.tripMetadata.delete('duplicate');
 add('unknown-direction',null);
 assert.equal(resolveRegionalCancellationIdentity(descriptor,active,options),null);
});

test('frequency metadata distinguishes unknown, absent and populated archive tables',()=>{
 const input={tripsCsv:'trip_id,route_id,service_id,direction_id\nt1,r1,s1,0\nt2,r1,s1,1\n',routesCsv:'route_id,route_type\nr1,2\n'};
 assert.equal(parseRegionalServiceMetadata(input).frequencyTripIds,null);
 assert.deepEqual([...parseRegionalServiceMetadata({...input,frequenciesCsv:''}).frequencyTripIds],[]);
 assert.deepEqual([...parseRegionalServiceMetadata({...input,frequenciesCsv:'trip_id,start_time,end_time,headway_secs,exact_times\nt1,08:00:00,09:00:00,600,0\nt2,08:00:00,09:00:00,600,1\n'}).frequencyTripIds],['t1','t2']);
 assert.throws(()=>parseRegionalServiceMetadata({...input,frequenciesCsv:'trip_id\nunknown\n'}),/Unknown GTFS frequency trip/);
 assert.equal(parseRegionalServiceMetadata(input).tripById.get('t1').directionId,0);
 assert.equal(parseRegionalServiceMetadata(input).tripById.get('t2').directionId,1);
});

test('complete cancellation index rejects selected or inconsistent archive tables',()=>{
 const serviceDate='20261219';
 const metadata=parseRegionalServiceMetadata({
  tripsCsv:'trip_id,route_id,service_id,direction_id\nt1,r1,s1,0\nt2,r1,s2,0\nt3,r2,s1,1\n',
  routesCsv:'route_id,route_type\nr1,2\nr2,3\n',
  calendarDatesCsv:'service_id,date,exception_type\ns1,20261219,1\ns2,20261219,2\n',
  frequenciesCsv:''
 });
 const trips=new Map(['t1','t2','t3'].map(id=>[id,[{departureTime:'25:15:00'}]]));
 const index=buildCompleteRegionalCancellationIndex(trips,metadata,serviceDate);
 assert.equal(index.complete,true);
 assert.deepEqual([...index.active.trips.keys()],['t1','t3']);
 assert.equal(resolveRegionalCancellationIdentity({routeId:'r1',directionId:0,startDate:serviceDate,startTime:'25:15:00'},index.active,index),'t1');
 assert.equal(buildCompleteRegionalCancellationIndex(new Map([['t1',trips.get('t1')]]),metadata,serviceDate),null);
 assert.equal(buildCompleteRegionalCancellationIndex(new Map([...trips,['t3',[]]]),metadata,serviceDate),null);
 assert.equal(buildCompleteRegionalCancellationIndex(trips,{...metadata,frequencyTripIds:null},serviceDate),null);
 assert.equal(buildCompleteRegionalCancellationIndex(trips,{...metadata,routeTypes:new Map([['r1',2]])},serviceDate),null);
 assert.equal(buildCompleteRegionalCancellationIndex(trips,{...metadata,serviceExceptions:new Map()},serviceDate),null);
});
