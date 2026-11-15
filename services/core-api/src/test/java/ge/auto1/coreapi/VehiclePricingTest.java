package ge.auto1.coreapi;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:vehiclepricing;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver","spring.session.jdbc.cleanup-cron=-"})
@ActiveProfiles("database") @AutoConfigureMockMvc
class VehiclePricingTest {
 @Autowired MockMvc http;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;@Autowired ListingService listings;@Autowired SourceInventoryService sources;
 @BeforeEach void clear(){db.update("DELETE FROM public_listing");db.update("DELETE FROM source_projection");db.update("DELETE FROM event_inbox");db.update("UPDATE connector_cursor SET last_sequence=0");}
 ObjectNode body(){var b=json.createObjectNode().put("title","Pricing fixture").put("make","Toyota").put("model","Camry").put("price","100.05").put("currency","USD").put("priceType","FIXED");
 b.putObject("specifications").put("vin","1hgcm82633a004352").put("engine","2.0 Turbo").put("engineDisplacement","2.0 L").put("exteriorColor","Blue").put("interiorColor","Black").put("cylinders",4).put("doors",4).put("condition","Checked by dealer").putArray("features").add("Camera").add("Camera");
 b.putObject("pricing").put("sourcePrice","100.05").put("currency","USD").put("markupFixed","0.10").put("markupPercent","2.50").put("inlandTransport","100").put("oceanTransport","200").put("insurance","10").put("customs","50").put("otherFees","0").put("confirmed",true).put("route","Fixture route");return b;}
 ListingService.Input input(ObjectNode body)throws Exception{return json.treeToValue(body,ListingService.Input.class);}
 @Test void detailsAndCalculationPersistAndRemainPrivateUntilPublication()throws Exception{
 var v=listings.create(input(body()),"fixture");assertEquals("1HGCM82633A004352",v.specifications().vin());assertEquals(List.of("Camera"),v.specifications().features());assertEquals("100.00",v.pricing().inlandTransport());
 http.perform(get("/api/v1/catalog/"+v.id())).andExpect(status().isNotFound());
 listings.transition(v.id(),"publish",v.revision(),"fixture");
 http.perform(get("/api/v1/catalog/"+v.id())).andExpect(status().isOk()).andExpect(jsonPath("$.priceType").value("FIXED")).andExpect(jsonPath("$.specifications.doors").value(4)).andExpect(jsonPath("$.quote.total").value("462.65")).andExpect(jsonPath("$.quote.confirmed").value(true));
 }
 @Test void omittedDetailsPreserveExistingAndCurrencyConflictRollsBack()throws Exception{
 var v=listings.create(input(body()),"fixture");var legacy=new ListingService.Input(v.title(),v.make(),v.model(),v.year(),v.price(),v.currency(),v.mileageKm(),v.fuelType(),v.transmission(),v.location(),v.description(),v.imageUrl(),v.revision());
 v=listings.update(v.id(),legacy,"fixture");assertEquals("FIXED",v.priceType());assertEquals("Camera",v.specifications().features().getFirst());assertTrue(v.pricing().confirmed());
 var change=body().put("currency","EUR").put("revision",v.revision());change.remove("pricing");String id=v.id();long revision=v.revision();
 assertThrows(ApiProblem.class,()->listings.update(id,input(change),"fixture"));assertEquals("USD",listings.get(id).currency());assertEquals(revision,listings.get(id).revision());
 }
 @Test void invalidVinNegativeCostMixedCurrencyAndBidConfirmationRejected()throws Exception{
 for(int i=0;i<4;i++){var bad=body();switch(i){case 0->bad.withObject("/specifications").put("vin","invalid");case 1->bad.withObject("/pricing").put("inlandTransport","-1");case 2->bad.withObject("/pricing").put("currency","EUR");case 3->bad.put("priceType","CURRENT_BID");}
 http.perform(post("/api/v1/admin/listings").with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(bad.toString())).andExpect(status().isBadRequest());}
 assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM public_listing",Integer.class));
 }
 @Test void confirmedPricingUpdateMayOmitRetainedPriceType()throws Exception{
 var v=listings.create(input(body()),"fixture");var edit=body().put("revision",v.revision());edit.remove("priceType");edit.withObject("/pricing").put("markupFixed","1.00");
 v=listings.update(v.id(),input(edit),"fixture");assertEquals("FIXED",v.priceType());assertEquals("1.00",v.pricing().markupFixed());assertTrue(v.pricing().confirmed());
 }
 @Test void missingCostsAreNotSilentlyZeroAndDecimalRoundingIsExact(){
 var p=new VehicleDetails.Pricing("0.05","USD","0","10","0","0","0","0","0",false,null,null);var q=VehicleDetails.quote(p,null,"USD");assertEquals("0.01",q.markup());assertEquals("0.06",q.total());
 var missing=new VehicleDetails.Pricing("10.00","USD",null,null,null,null,null,null,null,false,null,null);q=VehicleDetails.quote(missing,null,"USD");assertNull(q.total());assertEquals("10.00",q.knownSubtotal());assertTrue(q.missing().contains("oceanTransport"));assertFalse(q.confirmed());
 }
 ObjectNode page(int seq,String sourceId,String engine){var p=json.createObjectNode().put("nextCursor",seq);var e=p.putArray("items").addObject().put("sequence",seq).put("eventId",UUID.randomUUID().toString()).put("sourceId",sourceId).put("revision",seq);var d=e.putObject("data").put("externalListingId","fixture-vin").put("title","Source fixture").put("make","Toyota").put("model","Camry").put("price","100").put("currency","USD").put("sourceState","ACTIVE").put("priceType","BUY_NOW");d.putObject("specifications").put("vin","1HGCM82633A004352").put("engine",engine).put("doors",4).put("driveType","FWD");return p;}
 @Test void sourceMetadataPublishesRefreshesAndRespectsDealerOverride()throws Exception{
 String sourceId=UUID.randomUUID().toString();assertTrue(sources.applyPage(page(1,sourceId,"Engine one"),0));var v=sources.publish(sourceId,1L,"fixture");assertEquals("BUY_NOW",v.priceType());assertEquals("FWD",v.driveType());assertEquals("Engine one",v.specifications().engine());
 assertTrue(sources.applyPage(page(2,sourceId,"Engine two"),1));v=listings.get(v.id());assertEquals("Engine two",v.specifications().engine());
 var edit=body().put("revision",v.revision());edit.withObject("/specifications").put("engine","Dealer engine");v=listings.update(v.id(),input(edit),"fixture");assertTrue(sources.applyPage(page(3,sourceId,"Source overwrite"),2));assertEquals("Dealer engine",listings.get(v.id()).specifications().engine());assertEquals("FIXED",listings.get(v.id()).priceType());
 }
}
