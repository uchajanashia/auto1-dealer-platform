package ge.auto1.connectormanheim;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import static org.junit.jupiter.api.Assertions.*;

class VehicleNormalizationTest {
    private final ObjectMapper json=new ObjectMapper();
    private final ManheimClient client=new ManheimClient(new MockEnvironment(),json);

    @Test void verifiedSpecificationsPreserveUnitsAndBidNeverBecomesBuyNow()throws Exception{
        var vehicle=client.normalize(json.readTree("""
          {"id":"OVE.SPEC.1","vin":"1HGBH41JXMN109186","engineType":"V6","engineDisplacement":"3.5 L",
           "doorCount":4,"exteriorColor":"Blue","interiorColor":"Black","conditionGrade":3.7,"driveTrain":"AWD","bidPrice":5000}
          """));
        assertNull(vehicle.price());assertEquals("UNKNOWN",vehicle.priceType());
        assertEquals("3.5 L",vehicle.specifications().get("engineDisplacement"));assertEquals("V6",vehicle.specifications().get("engine"));
        assertEquals(4,vehicle.specifications().get("doors"));assertEquals("3.7",vehicle.specifications().get("conditionGrade"));
        assertFalse(vehicle.specifications().containsKey("condition"));assertFalse(vehicle.specifications().containsKey("cylinders"));
        var priced=client.normalize(json.readTree("{\"id\":\"OVE.SPEC.2\",\"buyNowPrice\":5000,\"doorCount\":-1,\"exteriorColor\":{\"private\":\"x\"}}"));
        assertEquals("BUY_NOW",priced.priceType());assertTrue(priced.specifications().isEmpty());
    }

    @Test void currentMainImageIsPreferredAndUnknownMileageUnitsRemainUnknown()throws Exception{
        var vehicle=client.normalize(json.readTree("""
            {"id":"OVE.FIXTURE.1","make":"BMW","model":"X5","year":2020,"odometer":12000,
             "mainImage":{"largeUrl":"https://images.example.test/main.jpg"},
             "images":[{"largeUrl":"https://images.example.test/gallery.jpg"}]}
            """));
        assertEquals("https://images.example.test/main.jpg",vehicle.imageUrl());assertNull(vehicle.mileageKm());
        assertEquals(java.util.List.of("https://images.example.test/main.jpg","https://images.example.test/gallery.jpg"),vehicle.imageUrls());
    }
    @Test void optionalMetadataCannotBreakCoreValidation()throws Exception{
        var item=json.createObjectNode().put("id","OVE.BOUNDS.1").put("vin"," 1hgbh41jxmn109186 ")
            .put("engineType","x".repeat(161)).put("engineDisplacement","x".repeat(61))
            .put("exteriorColor","x".repeat(81)).put("interiorColor","x".repeat(81))
            .put("conditionGrade","x".repeat(41)).put("driveTrain","x".repeat(41));
        assertEquals(java.util.Map.of("vin","1HGBH41JXMN109186"),client.normalize(item).specifications());
        for(String invalid:java.util.List.of("unknown","1HGBH41JXMN10918I","1HGBH41JXMN10918Q","1HGBH41JXMN10918600")){
            item.put("vin",invalid);assertTrue(client.normalize(item).specifications().isEmpty());
        }
    }
    @Test void invalidMainImageFallsBackOnlyToValidGalleryUrl()throws Exception{
        var vehicle=client.normalize(json.readTree("""
            {"id":"OVE.FIXTURE.2","mainImage":{"largeUrl":"javascript:alert(1)"},
             "images":[{"largeUrl":"https://user:password@images.example.test/private.jpg"},
                       {"largeUrl":"https://images.example.test/gallery.jpg"}]}
            """));
        assertEquals("https://images.example.test/gallery.jpg",vehicle.imageUrl());
        assertNull(client.normalize(json.readTree("{\"id\":\"OVE.FIXTURE.3\",\"mainImage\":{\"largeUrl\":\"file:///tmp/image.jpg\"}}")).imageUrl());
    }
}
