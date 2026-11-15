package ge.auto1.coreapi;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Domain state machine, deliberately NOT a production repository.
 * Persist this state and inbox atomically before wiring a message listener.
 */
public final class SourceProjection {
    public enum Result { APPLIED, DUPLICATE, STALE }
    public enum Publication { DRAFT, PUBLISHED, ARCHIVED, DELETED }
    public enum SourceState { UNKNOWN, ACTIVE, REMOVED }
    public enum RemovalEvidence { EXPLICIT_SOURCE_STATUS, VERIFIED_COMPLETE_SCANS, NONE }
    private final Set<UUID> processed = new HashSet<>();
    private long revision;
    private SourceState sourceState = SourceState.UNKNOWN;
    private Publication publication = Publication.DRAFT;
    private boolean suppressed;
    private String sourceTitle;
    private String titleOverride;

    public Result upsert(UUID eventId, long version, String title) {
        requireEvent(eventId, version);
        if (title == null || title.isBlank()) throw new IllegalArgumentException("Title required");
        if (processed.contains(eventId)) return Result.DUPLICATE;
        processed.add(eventId);
        if (version <= revision) return Result.STALE;
        revision = version;
        sourceState = SourceState.ACTIVE;
        sourceTitle = title;
        // Never auto-publish, clear manual suppression, or overwrite dealer edits.
        return Result.APPLIED;
    }

    public Result remove(UUID eventId, long version, RemovalEvidence evidence) {
        requireEvent(eventId, version);
        if (evidence == null || evidence == RemovalEvidence.NONE)
            throw new IllegalArgumentException("Verified removal evidence required");
        if (processed.contains(eventId)) return Result.DUPLICATE;
        processed.add(eventId);
        if (version <= revision) return Result.STALE;
        revision = version; // tombstone works even when no upsert has arrived
        sourceState = SourceState.REMOVED;
        if (publication == Publication.PUBLISHED) publication = Publication.ARCHIVED;
        return Result.APPLIED;
    }

    public void publish() {
        if (suppressed || sourceState != SourceState.ACTIVE)
            throw new IllegalStateException("Active, unsuppressed source required");
        publication = Publication.PUBLISHED;
    }
    public void delete() { suppressed = true; publication = Publication.DELETED; }
    public void restoreToDraft() { suppressed = false; publication = Publication.DRAFT; }
    public void overrideTitle(String title) {
        if (title == null || title.isBlank()) throw new IllegalArgumentException("Title required");
        titleOverride = title;
    }
    public void clearTitleOverride() { titleOverride = null; }
    public String title() { return titleOverride == null ? sourceTitle : titleOverride; }
    public long revision() { return revision; }
    public Publication publication() { return publication; }
    public SourceState sourceState() { return sourceState; }
    public boolean suppressed() { return suppressed; }
    private static void requireEvent(UUID id, long version) {
        if (id == null || version < 1) throw new IllegalArgumentException("Valid event ID and positive revision required");
    }
}
