package ge.auto1.coreapi;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static ge.auto1.coreapi.SourceProjection.*;

class SourceProjectionTest {
    @Test void importIsNotPublication() {
        var p = new SourceProjection();
        p.upsert(UUID.randomUUID(), 1, "Vehicle");
        assertEquals(Publication.DRAFT, p.publication());
    }
    @Test void duplicateAndOlderEventCannotRevertNewState() {
        var p = new SourceProjection(); var id = UUID.randomUUID();
        assertEquals(Result.APPLIED, p.upsert(id, 2, "New"));
        assertEquals(Result.DUPLICATE, p.upsert(id, 2, "New"));
        assertEquals(Result.STALE, p.upsert(UUID.randomUUID(), 1, "Old"));
        assertEquals("New", p.title());
    }
    @Test void removalBeforeUpsertCreatesTombstone() {
        var p = new SourceProjection();
        p.remove(UUID.randomUUID(), 3, RemovalEvidence.EXPLICIT_SOURCE_STATUS);
        assertEquals(Result.STALE, p.upsert(UUID.randomUUID(), 2, "Old"));
        assertEquals(SourceState.REMOVED, p.sourceState());
        assertThrows(IllegalStateException.class, p::publish);
    }
    @Test void removalArchivesAndReappearanceNeedsReview() {
        var p = new SourceProjection();
        p.upsert(UUID.randomUUID(), 1, "Car"); p.publish();
        p.remove(UUID.randomUUID(), 2, RemovalEvidence.VERIFIED_COMPLETE_SCANS);
        assertEquals(Publication.ARCHIVED, p.publication());
        p.upsert(UUID.randomUUID(), 3, "Back");
        assertEquals(Publication.ARCHIVED, p.publication());
    }
    @Test void manualDeleteSurvivesReimport() {
        var p = new SourceProjection();
        p.upsert(UUID.randomUUID(), 1, "Car"); p.publish(); p.delete();
        p.upsert(UUID.randomUUID(), 2, "Updated");
        assertEquals(Publication.DELETED, p.publication());
        assertThrows(IllegalStateException.class, p::publish);
        p.restoreToDraft();
        assertEquals(Publication.DRAFT, p.publication());
    }
    @Test void sourceDoesNotOverwriteDealerTitle() {
        var p = new SourceProjection(); p.upsert(UUID.randomUUID(), 1, "Source");
        p.overrideTitle("Dealer"); p.upsert(UUID.randomUUID(), 2, "Changed source");
        assertEquals("Dealer", p.title());
        p.clearTitleOverride(); assertEquals("Changed source", p.title());
    }
    @Test void failureCannotBecomeRemoval() {
        var p = new SourceProjection(); p.upsert(UUID.randomUUID(), 1, "Car"); p.publish();
        assertThrows(IllegalArgumentException.class, () -> p.remove(UUID.randomUUID(), 2, RemovalEvidence.NONE));
        assertEquals(Publication.PUBLISHED, p.publication());
        assertEquals(1, p.revision());
    }
}

