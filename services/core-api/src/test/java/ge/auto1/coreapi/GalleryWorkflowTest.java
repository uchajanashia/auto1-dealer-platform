package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:gallery;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver","spring.session.jdbc.cleanup-cron=-"})
@ActiveProfiles("database") @AutoConfigureMockMvc
class GalleryWorkflowTest {
    static final Path MEDIA;
    static{try{MEDIA=Files.createTempDirectory("auto1-gallery-test-");}catch(IOException e){throw new ExceptionInInitializerError(e);}}
    @DynamicPropertySource static void config(DynamicPropertyRegistry registry){registry.add("MEDIA_DIRECTORY",MEDIA::toString);}
    @Autowired MockMvc http;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;
    @BeforeEach void clear(){db.update("DELETE FROM public_listing");db.update("DELETE FROM media_asset");}
    @AfterAll static void cleanup()throws Exception{try(var files=Files.list(MEDIA)){for(Path path:files.toList())Files.delete(path);}Files.delete(MEDIA);}
    byte[] photo()throws Exception{var out=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(2200,1100,BufferedImage.TYPE_INT_RGB),"png",out);return out.toByteArray();}
    MockMultipartFile file()throws Exception{return new MockMultipartFile("file","../phone.png","image/png",photo());}
    String upload()throws Exception{
        return json.readTree(http.perform(multipart("/api/v1/admin/media").file(file()).with(user("manager").roles("MANAGER")).with(csrf())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("url").asText();
    }
    ObjectNode input(String... images){var body=json.createObjectNode().put("title","Gallery fixture");body.putNull("imageUrl");var array=body.putArray("imageUrls");for(String image:images)array.add(image);return body;}
    JsonNode create(ObjectNode body)throws Exception{return json.readTree(http.perform(post("/api/v1/admin/listings").with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());}
    JsonNode update(String id,ObjectNode body,int status)throws Exception{return json.readTree(http.perform(put("/api/v1/admin/listings/"+id).with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(body.toString())).andExpect(status().is(status)).andReturn().getResponse().getContentAsString());}
    void transition(String id,String action,long revision)throws Exception{http.perform(post("/api/v1/admin/listings/"+id+"/"+action).with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content("{\"revision\":"+revision+"}")).andExpect(status().isOk());}
    @Test void uploadRequiresWriteRoleAndCsrfAndRejectsNonImages()throws Exception{
        http.perform(multipart("/api/v1/admin/media").file(file()).with(csrf())).andExpect(status().isUnauthorized());
        http.perform(multipart("/api/v1/admin/media").file(file()).with(user("analyst").roles("ANALYST")).with(csrf())).andExpect(status().isForbidden());
        http.perform(multipart("/api/v1/admin/media").file(file()).with(user("manager").roles("MANAGER"))).andExpect(status().isForbidden());
        for(String content:List.of("not an image","<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))
            http.perform(multipart("/api/v1/admin/media").file(new MockMultipartFile("file","photo.jpg","image/jpeg",content.getBytes())).with(user("manager").roles("MANAGER")).with(csrf())).andExpect(status().isBadRequest());
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM media_asset",Integer.class));
    }
    @Test void sanitizedVariantsStayPrivateUntilPublishedAndHideImmediately()throws Exception{
        String url=upload();assertTrue(url.matches("/api/v1/media/[a-f0-9-]{36}"));
        http.perform(get(url)).andExpect(status().isNotFound());
        byte[] full=http.perform(get(url).with(user("analyst").roles("ANALYST"))).andExpect(status().isOk()).andExpect(content().contentType("image/jpeg")).andReturn().getResponse().getContentAsByteArray();
        assertEquals(2048,ImageIO.read(new ByteArrayInputStream(full)).getWidth());
        byte[] thumb=http.perform(get(url+"?size=thumb").with(user("manager").roles("MANAGER"))).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertEquals(360,ImageIO.read(new ByteArrayInputStream(thumb)).getWidth());
        var car=create(input(url));String id=car.path("id").asText();assertEquals(url,car.path("imageUrl").asText());
        http.perform(get(url)).andExpect(status().isNotFound());transition(id,"publish",1);
        http.perform(get(url)).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"));
        http.perform(get("/api/v1/catalog/"+id)).andExpect(jsonPath("$.imageUrls[0]").value(url));
        transition(id,"hide",2);http.perform(get(url)).andExpect(status().isNotFound());
        http.perform(get(url+"?size=../../secret")).andExpect(status().isNotFound());
    }
    @Test void galleryOrderingCoverAndOptimisticConflictAreAtomic()throws Exception{
        String a=upload(),b=upload();var car=create(input(a,b));String id=car.path("id").asText();
        var reordered=update(id,input(b,a).put("revision",1),200);assertEquals(b,reordered.path("imageUrl").asText());assertEquals(a,reordered.path("imageUrls").get(1).asText());
        update(id,input(a).put("revision",1),409);
        http.perform(get("/api/v1/admin/listings/"+id).with(user("manager").roles("MANAGER"))).andExpect(jsonPath("$.imageUrls.length()").value(2)).andExpect(jsonPath("$.imageUrl").value(b));
        update(id,input().put("revision",2),200);assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM listing_media WHERE listing_id=?",Integer.class,id));
    }
    @Test void invalidGalleryRollsBackListingAndLegacyEditsPreserveMultiplePhotos()throws Exception{
        var car=create(input("https://example.test/1.jpg","https://example.test/2.jpg"));String id=car.path("id").asText();
        var legacy=input();legacy.remove("imageUrls");legacy.put("imageUrl","https://example.test/1.jpg").put("revision",1);
        assertEquals(2,update(id,legacy,200).path("imageUrls").size());
        update(id,input("/api/v1/media/00000000-0000-0000-0000-000000000001").put("revision",2),400);
        http.perform(get("/api/v1/admin/listings/"+id).with(user("manager").roles("MANAGER"))).andExpect(jsonPath("$.revision").value(2));
        for(String url:List.of("javascript:alert(1)","//example.test/x","https://user:pass@example.test/x","/api/v1/media/../../secret"))assertThrows(ApiProblem.class,()->ImageGallery.normalize(List.of(url)));
        assertThrows(ApiProblem.class,()->ImageGallery.normalize(Collections.nCopies(21,"https://example.test/a.jpg")));
    }
}
