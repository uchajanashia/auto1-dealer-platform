package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.*;
import jakarta.annotation.PreDestroy;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.scheduling.annotation.*;

@Configuration @Profile({"database","infrastructure"}) @EnableScheduling
class ImportSchedulingConfiguration {}

@Service @Profile({"database","infrastructure"})
class ManheimService {
    // Bounds duplicate-detection memory independently of an operator's page-count configuration.
    private static final long MAX_TRACKED_LISTINGS=1_000_000;
    record Run(String id,String state,long seen,long stored,String errorCode,Instant startedAt,Instant completedAt){}
    record RunPage(List<Run> items,String nextCursor){}
    private record RunCursor(Instant startedAt,String id){}
    record Schedule(boolean enabled,int intervalMinutes,Instant nextRunAt){}
    record ConnectionAttempt(Instant attemptedAt,String outcome,String errorCode,Integer upstreamStatus,String upstreamAuthError){}
    record Status(String state,boolean credentialConfigured,Long credentialVersion,Instant lastValidatedAt,boolean endpointConfigured,Run lastRun,
        boolean loginAvailable,String loginMode,boolean demoMode,boolean connected,Instant authExpiresAt,Schedule schedule,ConnectionAttempt lastConnectionAttempt){}
    record Change(long sequence,String eventId,String sourceId,long revision,JsonNode data){}
    record Changes(List<Change> items,long nextCursor){}
    private final JdbcTemplate db;private final ManheimClient client;private final ManheimLoginClient login;private final TokenCipher cipher;private final ObjectMapper mapper;
    private final Environment env;private final TransactionTemplate tx;
    private final ManheimFetchWindow fetchWindow;
    // Transient diagnostic only: restart clears this; never persisted alongside credentials or import runs.
    private volatile ConnectionAttempt lastConnectionAttempt;
    private final ExecutorService worker=Executors.newSingleThreadExecutor(r->{Thread thread=new Thread(r,"manheim-import");thread.setDaemon(true);return thread;});
    ManheimService(JdbcTemplate db,ManheimClient client,ManheimLoginClient login,TokenCipher cipher,ObjectMapper mapper,Environment env,PlatformTransactionManager manager){
        this.db=db;this.client=client;this.login=login;this.cipher=cipher;this.mapper=mapper;this.env=env;this.tx=new TransactionTemplate(manager);
        fetchWindow=new ManheimFetchWindow(bounded("MANHEIM_FETCH_CONCURRENCY",2,1,4),client);
    }
    @PreDestroy void stop(){worker.shutdownNow();fetchWindow.close();}
    @Bean ApplicationRunner recoverInterruptedRuns(){return args->{
        db.update("UPDATE sync_run SET state='INTERRUPTED',error_code='PROCESS_RESTARTED',completed_at=CURRENT_TIMESTAMP(6) WHERE state IN ('QUEUED','RUNNING')");
        // Upgrade already validated stored credentials without ever returning/logging their claims.
        String stored=db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class);
        if(stored!=null)try{var metadata=AcceptedCredentialMetadata.read(cipher.decrypt(stored),mapper);
            if(metadata.expiresAt()!=null)db.update("UPDATE manheim_control SET auth_expires_at=? WHERE id=1 AND auth_expires_at IS NULL",Timestamp.from(metadata.expiresAt()));
        }catch(ConnectorProblem unreadable){/* Normal status/import path handles unavailable keys. */}
    };}
    Status status(){
        return db.queryForObject("SELECT * FROM manheim_control WHERE id=1",(r,n)->{
            Instant expires=instant(r,"auth_expires_at");boolean expired=expires!=null&&!expires.isAfter(Instant.now());
            String state=expired?"AUTH_REQUIRED":r.getString("state");
            boolean stored=r.getString("credential_ciphertext")!=null,connected=stored&&!Set.of("AUTH_REQUIRED","PERMISSION_DENIED","UNCONFIGURED").contains(state);
            boolean available=client.configured()&&login.configured();
            return new Status(state,stored,r.getLong("credential_version")==0?null:r.getLong("credential_version"),instant(r,"last_validated_at"),client.configured(),
                db.query("SELECT * FROM sync_run WHERE account_scope=? ORDER BY started_at DESC,id DESC LIMIT 1",ManheimService::run,account()).stream().findFirst().orElse(null),
                available,available?"PASSWORD":"UNAVAILABLE",login.fixture(),connected,expires,
                new Schedule(r.getBoolean("schedule_enabled"),r.getInt("interval_minutes"),connected&&r.getBoolean("schedule_enabled")?instant(r,"next_run_at"):null),lastConnectionAttempt);
        });
    }
    Status connect(String username,String password){
        return connectionAttempt(()->tx.executeWithoutResult(s->{
            lock();busy();
            if(!client.configured()||!login.configured())throw new ConnectorProblem(422,"LOGIN_UNAVAILABLE");
            cipher.encrypt("configuration-probe");
            ManheimLoginClient.Access access=login.login(username,password);
            client.fetch(access.token(),0,1);
            if(access.expiresAt()!=null&&!access.expiresAt().isAfter(Instant.now()))throw new ConnectorProblem(422,"AUTH_REQUIRED");
            acceptCredential(access.token(),access.expiresAt());
        }));
    }
    Status disconnect(){
        tx.executeWithoutResult(s->{lock();busy();
            db.update("UPDATE manheim_control SET credential_ciphertext=NULL,auth_expires_at=NULL,state='UNCONFIGURED',credential_version=credential_version+1,last_validated_at=NULL,schedule_enabled=FALSE,next_run_at=NULL WHERE id=1");
        });return status();
    }
    Status schedule(Boolean enabled,Integer minutes){
        if(enabled==null||minutes==null||minutes<5||minutes>1440)throw new ConnectorProblem(400,"INVALID_SCHEDULE");
        tx.executeWithoutResult(s->{
            lock();
            if(enabled&&!status().connected())throw new ConnectorProblem(409,"CREDENTIAL_REQUIRED");
            db.update("UPDATE manheim_control SET schedule_enabled=?,interval_minutes=?,next_run_at=? WHERE id=1",enabled,minutes,enabled?Timestamp.from(Instant.now().plusSeconds(minutes*60L)):null);
        });return status();
    }
    @Scheduled(fixedDelayString="${MANHEIM_SCHEDULE_POLL_MS:30000}",initialDelayString="${MANHEIM_SCHEDULE_INITIAL_DELAY_MS:30000}")
    void scheduledTick(){
        try{start(true);}catch(Exception ignored){/* Durable job/control state reports failures; never log credentials. */}
    }
    private void saveCredential(String encrypted,Instant expires){
        int minutes=db.queryForObject("SELECT interval_minutes FROM manheim_control WHERE id=1",Integer.class);
        boolean enabled=Boolean.TRUE.equals(db.queryForObject("SELECT schedule_enabled FROM manheim_control WHERE id=1",Boolean.class));
        db.update("UPDATE manheim_control SET credential_ciphertext=?,auth_expires_at=?,credential_version=credential_version+1,last_validated_at=CURRENT_TIMESTAMP(6),state='READY',next_run_at=? WHERE id=1",
            encrypted,expires==null?null:Timestamp.from(expires),enabled?Timestamp.from(Instant.now().plusSeconds(minutes*60L)):null);
    }
    private void acceptCredential(String token,Instant suppliedExpiry){
        var candidate=AcceptedCredentialMetadata.read(token,mapper);
        Instant expiry=suppliedExpiry;
        if(candidate.expiresAt()!=null&&(expiry==null||candidate.expiresAt().isBefore(expiry)))expiry=candidate.expiresAt();
        if(expiry!=null&&!expiry.isAfter(Instant.now()))throw new ConnectorProblem(422,"AUTH_REQUIRED");
        String bound=db.query("SELECT identity_hash FROM manheim_account_binding WHERE account_scope=?",(r,n)->r.getString(1),account()).stream().findFirst().orElse(null);
        // Establish an initial comparison against the previously validated token before rotating it.
        if(bound==null&&db.queryForObject("SELECT COUNT(*) FROM source_listing WHERE account_scope=?",Long.class,account())>0){String stored=db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class);
            if(stored!=null)bound=AcceptedCredentialMetadata.read(cipher.decrypt(stored),mapper).identityHash();}
        if(bound!=null&&!bound.equals(candidate.identityHash()))throw new ConnectorProblem(409,"ACCOUNT_SCOPE_MISMATCH");
        if(candidate.identityHash()!=null)db.update("INSERT INTO manheim_account_binding(account_scope,identity_hash) VALUES(?,?) ON DUPLICATE KEY UPDATE identity_hash=identity_hash",account(),candidate.identityHash());
        saveCredential(cipher.encrypt(token),expiry);
    }
    Status credential(String token){
        return connectionAttempt(()->{
        if(token==null||token.length()<8||token.length()>16384||token.chars().anyMatch(Character::isWhitespace))throw new ConnectorProblem(400,"INVALID_TOKEN");
        // Lock throughout validation so sync cannot race credential replacement.
        tx.executeWithoutResult(s->{
            lock();busy();
            String encrypted=cipher.encrypt(token); // validates encryption config before touching upstream
            client.fetch(token,0,1);
            acceptCredential(token,null);
        });
        });
    }
    private Status connectionAttempt(Runnable operation){
        Instant attemptedAt=Instant.now();
        try{
            operation.run();
            recordAttempt(new ConnectionAttempt(attemptedAt,"VALIDATED",null,200,null));
        }catch(ConnectorProblem error){
            recordAttempt(new ConnectionAttempt(attemptedAt,"REJECTED",error.code,error.upstreamStatus,error.upstreamAuthError));throw error;
        }catch(RuntimeException error){
            recordAttempt(new ConnectionAttempt(attemptedAt,"REJECTED","CONNECTION_FAILED",null,null));throw error;
        }
        return status();
    }
    private synchronized void recordAttempt(ConnectionAttempt attempt){
        if(lastConnectionAttempt==null||!attempt.attemptedAt().isBefore(lastConnectionAttempt.attemptedAt()))lastConnectionAttempt=attempt;
    }
    Run start(){return start(false);}
    private Run start(boolean automatic){return start(automatic,null);}
    private Run start(boolean automatic,String retryOf){
        String id=tx.execute(s->{
            lock();
            if(automatic){
                Status current=status();
                if(!current.connected()||!current.schedule().enabled()||current.schedule().nextRunAt()==null||current.schedule().nextRunAt().isAfter(Instant.now()))return null;
            }
            busy();
            if(retryOf!=null){Run previous=get(retryOf);if(Set.of("QUEUED","RUNNING","COMPLETED").contains(previous.state()))throw new ConnectorProblem(409,"RUN_NOT_RETRYABLE");}
            if(!client.configured())throw new ConnectorProblem(422,"ENDPOINT_UNCONFIGURED");
            String state=db.queryForObject("SELECT state FROM manheim_control WHERE id=1",String.class);
            if(!Set.of("READY","ERROR","RATE_LIMITED").contains(state))throw new ConnectorProblem(409,"CREDENTIAL_REQUIRED");
            if("RATE_LIMITED".equals(state)){
                var last=db.query("SELECT * FROM sync_run WHERE account_scope=? ORDER BY started_at DESC,id DESC LIMIT 1",ManheimService::run,account()).stream().findFirst().orElse(null);
                if(last!=null&&last.completedAt()!=null&&last.completedAt().plusSeconds(60).isAfter(Instant.now()))throw new ConnectorProblem(409,"RATE_LIMITED");
            }
            String runId=UUID.randomUUID().toString();
            db.update("INSERT INTO sync_run(id,account_scope,scope_version,state,started_at,retry_of) VALUES(?,?,1,'QUEUED',CURRENT_TIMESTAMP(6),?)",runId,account(),retryOf);
            int minutes=db.queryForObject("SELECT interval_minutes FROM manheim_control WHERE id=1",Integer.class);
            db.update("UPDATE manheim_control SET next_run_at=? WHERE id=1 AND schedule_enabled=TRUE",Timestamp.from(Instant.now().plusSeconds(minutes*60L)));
            return runId;
        });
        if(id==null)return null;
        worker.execute(()->execute(id));
        return get(id);
    }
    private void lock(){db.queryForObject("SELECT id FROM manheim_control WHERE id=1 FOR UPDATE",Integer.class);}
    private void busy(){if(db.queryForObject("SELECT COUNT(*) FROM sync_run WHERE state IN ('QUEUED','RUNNING')",Long.class)>0)throw new ConnectorProblem(409,"SYNC_BUSY");}
    Run get(String id){return db.query("SELECT * FROM sync_run WHERE id=? AND account_scope=?",ManheimService::run,id,account()).stream().findFirst().orElseThrow(()->new ConnectorProblem(404,"RUN_NOT_FOUND"));}
    Run requestStop(String id){tx.executeWithoutResult(s->{lock();Run run=get(id);if(Set.of("QUEUED","RUNNING").contains(run.state()))db.update("UPDATE sync_run SET cancel_requested=TRUE WHERE id=?",id);});return get(id);}
    // A moving-offset search cannot safely resume at an old offset. Retain the old run/checkpoint
    // and start a linked fresh scan; idempotent storage preserves all previously imported vehicles.
    Run retry(String id){return start(false,id);}
    private void checkStop(String id){if(Thread.currentThread().isInterrupted()||Boolean.TRUE.equals(db.queryForObject("SELECT cancel_requested FROM sync_run WHERE id=?",Boolean.class,id)))throw new ConnectorProblem(422,"INTERRUPTED");}
    RunPage history(int limit,String before){
        if(limit<1||limit>100||before==null)throw new ConnectorProblem(400,"INVALID_PAGE");
        RunCursor cursor=before.isEmpty()?null:decodeCursor(before);
        String sql="SELECT id,state,seen,stored_count,error_code,started_at,completed_at FROM sync_run WHERE account_scope=?";
        List<Object> args=new ArrayList<>();args.add(account());
        if(cursor!=null){sql+=" AND (started_at<? OR (started_at=? AND id<?))";Timestamp time=Timestamp.from(cursor.startedAt());args.add(time);args.add(time);args.add(cursor.id());}
        args.add(limit+1);
        List<Run> rows=db.query(sql+" ORDER BY started_at DESC,id DESC LIMIT ?",ManheimService::run,args.toArray());
        List<Run> items=List.copyOf(rows.subList(0,Math.min(limit,rows.size())));
        return new RunPage(items,rows.size()>limit?encodeCursor(items.getLast()):null);
    }
    private static String encodeCursor(Run run){
        return Base64.getUrlEncoder().withoutPadding().encodeToString((run.startedAt()+"|"+run.id()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
    private static RunCursor decodeCursor(String value){
        try{
            if(!value.matches("[A-Za-z0-9_-]{1,200}"))throw new IllegalArgumentException();
            String decoded=new String(Base64.getUrlDecoder().decode(value),java.nio.charset.StandardCharsets.UTF_8);
            String[] parts=decoded.split("\\|",-1);
            if(parts.length!=2||!parts[1].matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"))throw new IllegalArgumentException();
            Instant time=Instant.parse(parts[0]);
            if(time.isBefore(Instant.parse("1000-01-01T00:00:00Z"))||!time.isBefore(Instant.parse("9999-12-31T23:59:59Z"))||time.getNano()%1000!=0)throw new IllegalArgumentException();
            return new RunCursor(time,parts[1]);
        }catch(Exception invalid){throw new ConnectorProblem(400,"INVALID_PAGE");}
    }
    Changes changes(long after,int limit){
        if(after<0||limit<1||limit>500)throw new ConnectorProblem(400,"INVALID_PAGE");
        List<Change> items=db.query("SELECT * FROM source_change WHERE sequence_id>? ORDER BY sequence_id LIMIT ?",(r,n)->new Change(r.getLong("sequence_id"),r.getString("event_id"),r.getString("source_id"),r.getLong("revision"),json(r.getString("normalized_data"))),after,limit);
        return new Changes(items,items.isEmpty()?after:items.get(items.size()-1).sequence());
    }
    private void execute(String id){
        long seen=0,stored=0;
        try{
            db.update("UPDATE sync_run SET state='RUNNING' WHERE id=?",id);
            if(!status().connected())throw new ConnectorProblem(422,"AUTH_REQUIRED");
            String token=cipher.decrypt(db.queryForObject("SELECT credential_ciphertext FROM manheim_control WHERE id=1",String.class));
            ManheimAlbumClient albums=new ManheimAlbumClient(env,mapper);
            int size=bounded("MANHEIM_PAGE_SIZE",100,1,500),maxPages=bounded("MANHEIM_MAX_PAGES",1000,1,10000);
            int overlap=bounded("MANHEIM_PAGE_OVERLAP","onesearch".equals(env.getProperty("MANHEIM_API_MODE"))?25:0,0,100);
            long start=0,highestObservedTotal=0,duplicates=0;
            int consecutiveKnownPages=0,emptyPageRetries=0;
            long fetchNanos=0,storeNanos=0;
            long trackedLimit=Math.min(MAX_TRACKED_LISTINGS,(long)size*maxPages);
            Set<String> importedIds=new HashSet<>();
            Deque<ManheimFetchWindow.Page> ready=new ArrayDeque<>();
            for(int page=0;page<maxPages;page++){
                checkStop(id);
                // Page zero is serial: authorization and its first committed offset precede every speculative fetch.
                long fetchStarted=System.nanoTime();
                if(page>0&&ready.isEmpty()){
                    var wave=fetchWindow.fetch(token,start,size,size-Math.min(overlap,size/4),highestObservedTotal,maxPages-page);
                    for(var fetched:wave)if(fetched.result()!=null)highestObservedTotal=Math.max(highestObservedTotal,fetched.result().totalCount());
                    ready.addAll(wave);
                }
                ManheimFetchWindow.Page prefetched=ready.pollFirst();
                if(prefetched!=null&&(prefetched.start()!=start||prefetched.limit()!=size))throw new ConnectorProblem(422,"INCOMPLETE_RESPONSE");
                ManheimClient.Page result;
                while(true){
                    checkStop(id);
                    try{
                        if(prefetched!=null){if(prefetched.sizeFailure()!=null)throw prefetched.sizeFailure();result=prefetched.result();}
                        else{
                            var fetched=fetchWindow.single(token,start,size);
                            if(fetched.sizeFailure()!=null)throw fetched.sizeFailure();result=fetched.result();
                        }
                        // A successful but empty moving-search page can be transient. Retry only this shape,
                        // at most twice per run. Never retry authentication, rate-limit or network errors.
                        if(result.items().isEmpty()&&start<Math.max(highestObservedTotal,result.totalCount())&&emptyPageRetries<2){
                            emptyPageRetries++;ready.clear();prefetched=null;
                            try{Thread.sleep(250L*emptyPageRetries);}catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");}
                            continue;
                        }
                        break;
                    }
                    catch(ConnectorProblem failure){
                        // Only a fixed response-size rejection can shrink this same-offset request.
                        // At most nine halvings for the configured 500-record maximum; never retry auth/network failures.
                        if(!"INVALID_RESPONSE_SIZE".equals(failure.code)||size<=1)throw failure;
                        // Predicted later offsets are no longer contiguous after reducing this page's size.
                        ready.clear();prefetched=null;
                        size=Math.max(1,size/2);
                    }
                }
                fetchNanos+=System.nanoTime()-fetchStarted;
                checkStop(id);
                highestObservedTotal=Math.max(highestObservedTotal,result.totalCount());
                if(result.items().isEmpty()&&start<highestObservedTotal){
                    Map<String,Object> stopped=new LinkedHashMap<>();
                    stopped.put("start",start);stopped.put("pageSize",size);stopped.put("unique",importedIds.size());stopped.put("duplicates",duplicates);
                    stopped.put("highestObservedTotal",highestObservedTotal);stopped.put("latestObservedTotal",result.totalCount());
                    stopped.put("pageOverlap",Math.min(overlap,size/4));stopped.put("emptyPageRetries",emptyPageRetries);
                    stopped.put("fetchMillis",TimeUnit.NANOSECONDS.toMillis(fetchNanos));stopped.put("storeMillis",TimeUnit.NANOSECONDS.toMillis(storeNanos));
                    db.update("UPDATE sync_run SET checkpoint=? WHERE id=?",serialize(stopped),id);
                    throw new ConnectorProblem(422,"INCOMPLETE_RESPONSE");
                }
                // A short page advances by its actual count; discard speculative offsets that would leave a gap.
                if(result.items().size()<size)ready.clear();
                // Learn a first-page provider cap before speculative offsets are scheduled.
                // A later isolated short page still advances by its actual length without shrinking all pages.
                if(page==0&&!result.items().isEmpty()&&result.items().size()<size&&result.items().size()<result.totalCount())
                    size=result.items().size();
                // Validate the complete page before committing any of this page.
                List<ManheimClient.Vehicle> vehicles=result.items().stream().map(client::normalize).toList();
                // Moving search results may overlap. Keep the first observation per identity in this run,
                // but retain every novel vehicle from a mixed page instead of discarding the whole page.
                Map<String,ManheimClient.Vehicle> novel=new LinkedHashMap<>();
                for(var vehicle:vehicles)if(!importedIds.contains(vehicle.externalListingId()))novel.putIfAbsent(vehicle.externalListingId(),vehicle);
                Map<String,JsonNode> raw=new HashMap<>();
                for(JsonNode item:result.items())raw.putIfAbsent(item.path("id").asText(),item);
                for(var entry:novel.entrySet()){
                    checkStop(id);
                    var images=albums.fetch(token,raw.get(entry.getKey()));
                    if(images!=null&&!images.isEmpty())entry.setValue(client.withAlbum(entry.getValue(),images));
                }
                long unique=(long)importedIds.size()+novel.size();
                if(unique>trackedLimit)throw new ConnectorProblem(422,"LIMIT_REACHED");
                long nextSeen=seen+vehicles.size(),pageEnd=start+vehicles.size();
                int pageOverlap=Math.min(overlap,size/4);
                long nextStart=pageEnd>=highestObservedTotal||vehicles.size()<=pageOverlap?pageEnd:pageEnd-pageOverlap;
                long nextDuplicates=duplicates+vehicles.size()-novel.size(),previousStored=stored;
                int nextKnownPages=!vehicles.isEmpty()&&novel.isEmpty()?consecutiveKnownPages+1:0;
                Map<String,Object> progress=new LinkedHashMap<>();
                progress.put("start",nextStart);progress.put("pageSize",size);progress.put("unique",unique);progress.put("duplicates",nextDuplicates);
                progress.put("highestObservedTotal",highestObservedTotal);progress.put("latestObservedTotal",result.totalCount());
                progress.put("consecutiveKnownPages",nextKnownPages);progress.put("pageOverlap",pageOverlap);progress.put("emptyPageRetries",emptyPageRetries);
                progress.put("fetchMillis",TimeUnit.NANOSECONDS.toMillis(fetchNanos));
                long storeStarted=System.nanoTime(),previousStoreNanos=storeNanos;
                long changed=Objects.requireNonNull(tx.execute(s->{
                    checkStop(id);
                    long updates=new ManheimPageStore(db,mapper).store(account(),novel.values());
                    progress.put("storeMillis",TimeUnit.NANOSECONDS.toMillis(previousStoreNanos+System.nanoTime()-storeStarted));
                    // Vehicle changes and their progress checkpoint commit together.
                    db.update("UPDATE sync_run SET seen=?,stored_count=?,checkpoint=? WHERE id=?",nextSeen,previousStored+updates,serialize(progress),id);
                    return updates;
                }));
                storeNanos+=System.nanoTime()-storeStarted;
                importedIds.addAll(novel.keySet());
                // seen counts all validated rows; the intentional boundary overlap is consumed only once.
                seen=nextSeen;stored+=changed;start=nextStart;duplicates=nextDuplicates;consecutiveKnownPages=nextKnownPages;
                // A fully known page is not proof that later offsets contain no new vehicles when the
                // provider's result set moves. Continue while the offset advances; maxPages, the observed
                // provider total and the empty-tail guard bound the scan, and the unique/total check still
                // prevents a partial or unstable pass from being reported as complete.
                if(pageEnd>=highestObservedTotal){
                    boolean complete=unique>=highestObservedTotal;
                    tx.executeWithoutResult(s->{
                        db.update("UPDATE sync_run SET state=?,error_code=?,complete_snapshot=FALSE,completed_at=CURRENT_TIMESTAMP(6) WHERE id=?",complete?"COMPLETED":"PARTIAL",complete?null:"INCOMPLETE_RESPONSE",id);
                        db.update("UPDATE manheim_control SET state=? WHERE id=1",complete?"READY":"ERROR");
                    });return;
                }
            }
            throw new ConnectorProblem(422,"LIMIT_REACHED");
        }catch(Exception error){
            String rawCode=error instanceof ConnectorProblem problem?problem.code:"IMPORT_FAILED";
            String code="CREDENTIAL_UNREADABLE".equals(rawCode)?"AUTH_REQUIRED":rawCode;
            String state=Set.of("AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED","INTERRUPTED","LIMIT_REACHED").contains(code)?code:
                seen>0&&"INCOMPLETE_RESPONSE".equals(code)?"PARTIAL":"FAILED";
            String control=Set.of("AUTH_REQUIRED","PERMISSION_DENIED","RATE_LIMITED").contains(code)?code:"ERROR";
            tx.executeWithoutResult(s->{
                db.update("UPDATE sync_run SET state=?,error_code=?,completed_at=CURRENT_TIMESTAMP(6) WHERE id=?",state,code,id);
                db.update("UPDATE manheim_control SET state=? WHERE id=1",control);
            });
        }
    }
    private String account(){
        String scope=env.getProperty("MANHEIM_ACCOUNT_SCOPE","default");
        if(!scope.matches("[A-Za-z0-9._-]{1,64}"))throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");return scope;
    }
    private int bounded(String key,int fallback,int min,int max){
        try{int value=Integer.parseInt(env.getProperty(key,""+fallback));if(value<min||value>max)throw new IllegalArgumentException();return value;}
        catch(IllegalArgumentException e){throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");}
    }
    private String serialize(Object data){try{return mapper.writeValueAsString(data);}catch(Exception e){throw new ConnectorProblem(500,"DATA_ENCODING_FAILED");}}
    private JsonNode json(String text){
        try{JsonNode node=mapper.readTree(text);return node.isTextual()?mapper.readTree(node.asText()):node;}catch(Exception e){throw new ConnectorProblem(500,"DATA_ENCODING_FAILED");}
    }
    private static Instant instant(ResultSet r,String column)throws SQLException{Timestamp ts=r.getTimestamp(column);return ts==null?null:ts.toInstant();}
    private static Run run(ResultSet r,int n)throws SQLException{return new Run(r.getString("id"),r.getString("state"),r.getLong("seen"),r.getLong("stored_count"),r.getString("error_code"),instant(r,"started_at"),instant(r,"completed_at"));}
}
