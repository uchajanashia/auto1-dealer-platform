package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.*;
import org.junit.jupiter.api.*;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class BrowserReconnectServiceTest {
    ManheimClient client;
    MockEnvironment env;
    MutableClock clock;
    BrowserReconnectService service;
    ObjectNode status;
    @BeforeEach void setup(){
        client=mock(ManheimClient.class);env=new MockEnvironment().withProperty("MANHEIM_BROWSER_RECONNECT_ENABLED","true");
        clock=new MutableClock();service=new BrowserReconnectService(client,env,clock);
        status=new ObjectMapper().createObjectNode().put("demoMode",false).put("endpointConfigured",true);
        when(client.configured()).thenReturn(true);when(client.status()).thenReturn(status);when(client.credential(anyString())).thenAnswer(call->status.deepCopy());
    }
    @Test void disabledOrUnconfiguredReconnectNeverCreatesTicket(){
        env.setProperty("MANHEIM_BROWSER_RECONNECT_ENABLED","false");
        assertEquals("BROWSER_RECONNECT_UNAVAILABLE",assertThrows(ApiProblem.class,()->service.create("owner","session")).code);
        verify(client,never()).status();
        env.setProperty("MANHEIM_BROWSER_RECONNECT_ENABLED","true");when(client.configured()).thenReturn(false);
        assertFalse(service.available(status));assertThrows(ApiProblem.class,()->service.create("owner","session"));verify(client,never()).status();
    }
    @Test void ticketIsOwnerSessionBoundAndSingleUse(){
        var ticket=service.create("owner","session-a");assertEquals(43,ticket.ticket().length());assertEquals(clock.instant().plusSeconds(120),ticket.expiresAt());
        assertEquals("BROWSER_RECONNECT_INVALID",assertThrows(ApiProblem.class,()->service.complete("other-owner","session-a",ticket.ticket(),"candidate")).code);
        assertEquals("BROWSER_RECONNECT_INVALID",assertThrows(ApiProblem.class,()->service.complete("owner","session-b",ticket.ticket(),"candidate")).code);
        assertTrue(service.complete("owner","session-a",ticket.ticket(),"candidate").path("browserReconnectAvailable").asBoolean());
        assertEquals("BROWSER_RECONNECT_INVALID",assertThrows(ApiProblem.class,()->service.complete("owner","session-a",ticket.ticket(),"candidate")).code);
        verify(client,times(1)).credential("candidate");
    }
    @Test void expiredOrSupersededTicketsCannotBeCompleted(){
        var old=service.create("owner","session");var current=service.create("owner","session");assertNotEquals(old.ticket(),current.ticket());
        assertThrows(ApiProblem.class,()->service.complete("owner","session",old.ticket(),"candidate"));
        clock.now=clock.now.plusSeconds(120);
        assertEquals("BROWSER_RECONNECT_INVALID",assertThrows(ApiProblem.class,()->service.complete("owner","session",current.ticket(),"candidate")).code);
        verify(client,never()).credential(anyString());
    }
    @Test void demoOrEndpointChangeBlocksCompletionAndCredentialFailureConsumesTicket(){
        for(boolean demo:new boolean[]{true,false}){
            status.put("demoMode",false).put("endpointConfigured",true);var ticket=service.create("owner","session");
            status.put("demoMode",demo).put("endpointConfigured",demo);
            assertFalse(service.available(status));assertEquals("BROWSER_RECONNECT_UNAVAILABLE",assertThrows(ApiProblem.class,()->service.complete("owner","session",ticket.ticket(),"candidate")).code);
        }
        verify(client,never()).credential(anyString());
        status.put("demoMode",false).put("endpointConfigured",true);var ticket=service.create("owner","session");
        when(client.credential(anyString())).thenThrow(new ApiProblem(400,"AUTH_REQUIRED","Rejected candidate"));
        assertEquals("AUTH_REQUIRED",assertThrows(ApiProblem.class,()->service.complete("owner","session",ticket.ticket(),"candidate")).code);
        assertEquals("BROWSER_RECONNECT_INVALID",assertThrows(ApiProblem.class,()->service.complete("owner","session",ticket.ticket(),"candidate")).code);
        verify(client,times(1)).credential("candidate");
    }
    @Test void pendingCapacityIsBoundedAndExpiredEntriesAreReclaimed(){
        for(int i=0;i<256;i++)service.create("owner","session-"+i);
        assertEquals("BROWSER_RECONNECT_BUSY",assertThrows(ApiProblem.class,()->service.create("owner","overflow-session")).code);
        clock.now=clock.now.plusSeconds(121);assertNotNull(service.create("owner","fresh-session"));
    }
    static final class MutableClock extends Clock {
        Instant now=Instant.parse("2026-11-06T12:00:00Z");
        public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId zone){return this;}public Instant instant(){return now;}
    }
}
