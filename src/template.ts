export const template = String.raw`
  <div class="shell">
    <header class="topbar">
      <div class="brand"><div class="mark">FR</div><div><div class="brand-name">Finish Room</div><div class="brand-sub">A studio for finishing what you start</div></div></div>
      <div class="top-actions"><span id="cloudState" class="cloud-state" role="status">Local only</span><button class="quiet" id="syncCloudBtn" type="button">Sync now</button><button class="quiet" id="authBtn" type="button">Sign in</button><button class="quiet" id="tracksBtn" type="button">All tracks</button><button class="quiet hidden" id="dashboardBtn" type="button">Current track</button><button class="quiet" id="exportBtn">Export backup</button><button class="primary" id="newProjectBtn">＋ New track</button></div>
    </header>
    <section class="tracks-page hidden" id="tracksPage" aria-labelledby="tracksPageTitle">
      <div class="tracks-page-head"><div><div class="eyebrow">The full lineup</div><h1 id="tracksPageTitle">All tracks</h1><p>Every song, grouped by its place in the production journey.</p></div><span class="count" id="trackTotal"></span></div>
      <div class="track-groups" id="trackGroups"></div>
      <div class="tracks-page-footer">Progress shows completed production tasks across all stages.</div>
    </section>
    <div id="dashboardPage">
    <section class="intro">
      <div><div class="eyebrow">Your music, in motion</div><h1>Take the track<br>all the way.</h1><p>A clear next step for every song, from the first spark to release day.</p></div>
      <div class="select-wrap"><label class="field-label" for="projectSelect">Current track</label><select class="project-select" id="projectSelect"></select></div>
    </section>
    <section class="hero" aria-live="polite">
      <div class="hero-top"><div><div class="eyebrow" id="heroEyebrow">IN PROGRESS · STAGE 01</div><div class="track-title" id="heroTitle"></div><div class="track-meta" id="heroMeta"></div></div><div class="status-pill" id="statusPill">In progress</div></div>
      <div class="progress-area"><div><div class="progress-label"><span>Overall progress</span><span id="progressText">0 of 0 tasks</span></div><div class="track-progress"><span id="progressFill"></span></div></div><div class="progress-count"><span id="progressPercent">0%</span> <small>done</small></div></div>
      <div class="stats"><span><strong id="stageStat">01</strong>current stage</span><span><strong id="todoStat">0</strong>open to-dos</span><span><strong id="dateStat">—</strong>target release</span></div>
    </section>
    <section class="card audio-card" aria-labelledby="audioTitle">
      <div class="audio-head"><div><h2 class="section-kicker" id="audioTitle">Audio versions <span class="count" id="versionCount">0</span></h2><p>Keep every arrangement, mix and master under the same track.</p></div><div class="audio-tools"><button class="small-action" type="button" id="connectAudioFolder">Connect Audio Folder</button><label class="upload-label" for="audioUpload">Upload MP3s<input id="audioUpload" type="file" accept="audio/mpeg,.mp3" multiple></label></div></div>
      <div class="folder-panel"><div class="folder-head"><div><strong>iCloud export folder</strong><p id="folderStatus">No export folder connected in this browser.</p></div><button class="small-action" type="button" id="scanAudioFolder">Scan folder</button></div><div class="folder-matches" id="folderMatches"></div></div>
      <div class="audio-version-list" id="audioVersionList" aria-label="Audio versions for current track"></div>
      <div id="versionDetail" class="version-detail hidden">
        <div class="version-detail-head"><div><div class="eyebrow">SELECTED AUDIO VERSION</div><h3 id="audioFilename" class="version-filename"></h3></div><button class="audio-remove" id="removeAudio" type="button">Unlink version</button></div>
        <div class="version-fields" id="audioVersionFields">
          <div class="detail-field"><label for="audioTrackVersion">TRACK VER</label><input id="audioTrackVersion" data-version-field="trackVersion" maxlength="40" placeholder="e.g. 19"></div>
          <div class="detail-field"><label for="audioArrangementVersion">ARG VER</label><input id="audioArrangementVersion" data-version-field="arrangementVersion" maxlength="40" placeholder="e.g. 10.5"></div>
          <div class="detail-field"><label for="audioMixVersion">MIX VER</label><input id="audioMixVersion" data-version-field="mixVersion" maxlength="40" placeholder="e.g. 5.5"></div>
          <div class="detail-field"><label for="audioMasteredVersion">MSTRD VER</label><input id="audioMasteredVersion" data-version-field="masteredVersion" maxlength="40" placeholder="e.g. 5.0"></div>
        </div>
        <div id="audioEmpty" class="audio-empty">Select an audio version.</div>
        <div id="audioWorkspace" class="audio-workspace"><div><audio class="audio-player" id="audioPlayer" controls preload="metadata"></audio><div class="audio-meta"><span id="audioDuration">Duration unavailable</span><button class="small-action" id="captureTimestamp" type="button">Use current time</button></div><form class="timestamp-form" id="timestampForm"><textarea id="timestampText" maxlength="500" placeholder="What do you hear or want to change at this point?" aria-label="Note at current playback time"></textarea><button class="primary" type="submit">Add note</button></form></div><div><h3 class="section-kicker">Moments to revisit <span class="count" id="timestampCount"></span></h3><div class="timestamp-notes" id="timestampNotes"></div></div></div>
      </div>
    </section>
    <section class="card details-card" aria-labelledby="detailsTitle"><h2 class="section-kicker details-title" id="detailsTitle">Track details</h2><div class="details-layout"><div><div class="art-preview" id="artPreview"><span id="artPlaceholder">Add artwork<br>Square art displays in full.</span><img id="artImage" class="hidden" alt="Track artwork"></div><div class="art-actions"><label class="upload-label" for="artUpload">Add Art<input id="artUpload" type="file" accept="image/*"></label><button class="audio-remove hidden" id="removeArt" type="button">Remove Art</button></div></div><div class="details-fields" id="detailsFields"><div class="detail-field"><label for="detailTrackType">Track type</label><select id="detailTrackType" data-track-field="trackType"><option value="">Choose type</option><option>Original</option><option>Remix</option></select></div><div class="detail-field"><label for="detailReleaseType">Release type</label><select id="detailReleaseType" data-track-field="releaseType"><option value="">Choose release type</option><option>Album</option><option>EP</option><option>LP</option><option>Single</option></select></div><div class="detail-field"><label for="detailBpm">BPM</label><input id="detailBpm" data-track-field="bpm" type="number" min="1" max="400" step="0.1" placeholder="e.g. 124"></div><div class="detail-field"><label for="detailKey">Key</label><input id="detailKey" data-track-field="key" maxlength="30" placeholder="e.g. F minor"></div><div class="detail-field"><label for="detailGenre">Genre</label><input id="detailGenre" data-track-field="genre" maxlength="60" placeholder="e.g. Deep house"></div></div></div></section>
    <main class="layout">
      <aside class="card stage-nav"><h2 class="section-kicker">Production path</h2><nav class="stage-list" id="stageList" aria-label="Production stages"></nav><div class="stage-foot">Move at your own pace. The goal is progress, not perfection.</div></aside>
      <section class="card main-card"><div class="main-head"><div><div class="eyebrow" id="stageEyebrow">STAGE 01</div><h2 id="stageTitle">Idea</h2><p id="stageDesc"></p></div><button class="small-action" id="completeStageBtn">Complete stage ✓</button></div><div class="task-list" id="taskList"></div><form class="add-task" id="taskForm"><input id="taskInput" placeholder="Add a task for this stage…" maxlength="100" aria-label="New stage task"><button class="small-action" type="submit">Add task</button></form></section>
      <aside class="side-stack">
        <section class="card side-card"><div class="side-heading"><h2 class="section-kicker">Personal to-dos</h2><span class="count" id="todoCount">0 open</span></div><form class="todo-form" id="todoForm"><input id="todoInput" placeholder="One small next move…" maxlength="100" aria-label="New personal to-do"><button class="primary" type="submit">Add</button></form><div id="todoList"></div></section>
        <section class="card side-card"><div class="side-heading"><h2 class="section-kicker">Studio notes</h2></div><textarea class="notes" id="notes" maxlength="5000" placeholder="Capture lyrics, mix ideas, references, decisions…" aria-label="Studio notes"></textarea><div class="save-state"><span class="save-dot"></span><span id="saveState">Saved on this device</span></div></section>
        <section class="card side-card"><h2 class="section-kicker">Keep it moving</h2><div class="quick-tip">If a task feels too big, write the smallest action that gets you back into the session.</div></section>
      </aside>
    </main>
    <footer class="footer"><span>Your projects save automatically in this browser.</span><button id="resetBtn">Restore starter project</button></footer>
    </div>
  </div>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <div class="modal-back" id="modalBack" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><form class="modal" id="projectForm"><h3 id="modalTitle">Start a new track</h3><div class="form-grid"><div class="detail-field"><label for="newTitle">Track title</label><input id="newTitle" placeholder="Track title" required maxlength="70"></div><div class="detail-field"><label for="newDate">Target release date</label><input id="newDate" type="date" aria-label="Target release date (optional)"></div><div class="detail-field"><label for="newTrackType">Track type</label><select id="newTrackType"><option value="">Choose type</option><option>Original</option><option>Remix</option></select></div><div class="detail-field"><label for="newReleaseType">Release type</label><select id="newReleaseType"><option value="">Choose release type</option><option>Album</option><option>EP</option><option>LP</option><option>Single</option></select></div><div class="detail-field"><label for="newBpm">BPM</label><input id="newBpm" type="number" min="1" max="400" step="0.1" placeholder="e.g. 124"></div><div class="detail-field"><label for="newKey">Key</label><input id="newKey" maxlength="30" placeholder="e.g. F minor"></div><div class="detail-field"><label for="newGenre">Genre</label><input id="newGenre" maxlength="60" placeholder="e.g. Deep house"></div></div><label class="upload-label" for="newArtFile">Add Art<input id="newArtFile" type="file" accept="image/*"></label><div class="modal-actions"><button class="quiet" type="button" id="cancelModal">Cancel</button><button class="primary" type="submit">Create track</button></div></form></div>
  <div class="modal-back" id="deleteConfirmBack" role="alertdialog" aria-modal="true" aria-labelledby="deleteConfirmTitle" aria-describedby="deleteConfirmText"><div class="modal"><h3 id="deleteConfirmTitle">Delete this track?</h3><p id="deleteConfirmText" style="color:var(--muted);font-size:12px;margin:0 0 18px"></p><div class="modal-actions"><button class="quiet" type="button" id="cancelDelete">Keep track</button><button class="track-delete" type="button" id="confirmDelete">Delete track</button></div></div></div>


  <div class="modal-back" id="authModalBack" role="dialog" aria-modal="true" aria-labelledby="authTitle">
    <form class="modal" id="authForm" method="post">
      <h3 id="authTitle">Sign in to Finish Room</h3>
      <p class="auth-copy">Use your existing account to sync your tracks.</p>
      <label class="field-label" for="authEmail">Email address</label>
      <input id="authEmail" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false">
      <label class="field-label" for="authPassword">Password</label>
      <input id="authPassword" type="password" autocomplete="current-password" required>
      <div id="authError" role="alert"></div>
      <div class="modal-actions">
        <button class="quiet" type="button" id="cancelAuth">Cancel</button>
        <button class="primary" type="submit" id="submitAuth">Sign in</button>
      </div>
    </form>
  </div>
`;
