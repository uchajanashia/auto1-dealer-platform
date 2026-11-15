package ge.auto1.connectormanheim;

import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Bounded speculative fetches only; the importer remains the sole ordered database writer. */
final class ManheimFetchWindow implements AutoCloseable {
    record Page(long start,int limit,ManheimClient.Page result,ConnectorProblem sizeFailure) {}
    private final int concurrency;
    private final ManheimClient client;
    private final ThreadPoolExecutor workers;

    ManheimFetchWindow(int concurrency,ManheimClient client){
        if(concurrency<1||concurrency>4)throw new ConnectorProblem(400,"CONFIGURATION_REQUIRED");
        this.concurrency=concurrency;this.client=client;
        AtomicInteger sequence=new AtomicInteger();
        workers=new ThreadPoolExecutor(concurrency,concurrency,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(concurrency),task->{
            Thread thread=new Thread(task,"manheim-fetch-"+sequence.incrementAndGet());thread.setDaemon(true);return thread;
        },new ThreadPoolExecutor.AbortPolicy());
    }

    List<Page> fetch(String token,long start,int limit,long highestTotal,int remainingPages){
        return fetch(token,start,limit,limit,highestTotal,remainingPages);
    }
    List<Page> fetch(String token,long start,int limit,int stride,long highestTotal,int remainingPages){
        if(stride<1||stride>limit)throw new ConnectorProblem(400,"INVALID_PAGE");
        BlockingQueue<Future<Page>> completed=new ArrayBlockingQueue<>(concurrency);
        List<Future<Page>> pending=new ArrayList<>();boolean successful=false;
        try{
            for(int index=0;index<Math.min(concurrency,remainingPages);index++){
                long offset=start+(long)index*stride;if(offset>=highestTotal)break;
                FutureTask<Page> task=new FutureTask<>(()->{
                    try{return new Page(offset,limit,client.fetch(token,offset,limit),null);}
                    catch(ConnectorProblem failure){
                        if(!"INVALID_RESPONSE_SIZE".equals(failure.code))throw failure;
                        return new Page(offset,limit,null,failure);
                    }
                }){@Override protected void done(){completed.add(this);}};
                pending.add(task);workers.execute(task);
            }
            if(pending.isEmpty())throw new ConnectorProblem(422,"INCOMPLETE_RESPONSE");
            List<Page> pages=new ArrayList<>();
            // Observe errors in completion order, not offset order: a later 429 cancels an earlier slow request.
            for(int index=0;index<pending.size();index++)pages.add(completed.take().get());
            pages.sort(Comparator.comparingLong(Page::start));successful=true;return pages;
        }catch(InterruptedException interrupted){
            Thread.currentThread().interrupt();throw new ConnectorProblem(422,"INTERRUPTED");
        }catch(ExecutionException failed){
            if(failed.getCause() instanceof ConnectorProblem problem)throw problem;
            throw new ConnectorProblem(422,"UPSTREAM_UNAVAILABLE");
        }catch(CancellationException cancelled){
            throw new ConnectorProblem(422,"INTERRUPTED");
        }catch(RejectedExecutionException stopped){
            throw new ConnectorProblem(422,workers.isShutdown()?"INTERRUPTED":"IMPORT_FAILED");
        }finally{
            if(!successful){pending.forEach(future->future.cancel(true));workers.purge();}
        }
    }

    Page single(String token,long start,int limit){return fetch(token,start,limit,start+1,1).getFirst();}

    @Override public void close(){for(Runnable queued:workers.shutdownNow())if(queued instanceof Future<?> future)future.cancel(true);}
}
