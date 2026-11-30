import {Injectable} from '@angular/core';
import {Observable, Subject, filter, map} from 'rxjs';

/** Session lifecycle event consumed by caches and preference stores. */
export type SessionChangeKind = 'signedIn' | 'signedOut';

export interface SessionChange {
  readonly kind: SessionChangeKind;
}

/** Dependency-free session events, safe to inject from stores and services. */
@Injectable({providedIn: 'root'})
export class SessionStateService {
  private readonly changes = new Subject<SessionChange>();

  readonly changed$: Observable<SessionChange> = this.changes.asObservable();
  readonly signedIn$: Observable<void> = this.ofKind('signedIn');
  readonly signedOut$: Observable<void> = this.ofKind('signedOut');

  /** First sign-in of a session: caches reset and preferences are rehydrated. */
  notifySignedIn(): void {
    this.changes.next({kind: 'signedIn'});
  }

  /** Sign-out, deletion or invalidation: in-memory caches must be dropped. */
  notifySignedOut(): void {
    this.changes.next({kind: 'signedOut'});
  }

  private ofKind(kind: SessionChangeKind): Observable<void> {
    return this.changed$.pipe(
      filter((change) => change.kind === kind),
      map(() => undefined),
    );
  }
}
