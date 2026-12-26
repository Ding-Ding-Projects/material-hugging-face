// Every Hub action the app can send, in one list. The main process sends only what is listed here,
// and the "Every action" page draws a form for each entry, so the two can never disagree.
//
// op(id, group, 'METHOD /path/{name}', [English, Cantonese], [params], options)
// A parameter is 'name' or 'name:type', with * for required and [a|b] for a fixed choice. Path
// parameters are recognised by name; the rest go to the query for GET and to the JSON body
// otherwise. A dot in a name makes a nested value ("item.id"). The option fixed is sent as it is,
// and whole names the parameter that is the body itself.

const TYPES = 'text|int|number|bool|list|json|map|repo|long|date|secret';
function param(spec) {
  const m = new RegExp(`^([A-Za-z_.\\[\\]]+?)(\\*?)(?::(${TYPES}))?(?:\\[([^\\]]*)\\])?(?:=(.*))?$`).exec(spec);
  if (!m) throw new Error(`Bad parameter: ${spec}`);
  const p = { name: m[1], type: m[4] ? 'choice' : m[3] ?? 'text', required: m[2] === '*' };
  if (m[4]) p.options = m[4].split('|');
  if (m[5] !== undefined) p.value = m[5];
  return p;
}

export const OPS = [];
function op(id, group, route, title, params = [], o = {}) {
  const [method, path] = route.split(' ');
  const inPath = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const list = params.map(param);
  for (const p of list) p.in = inPath.includes(p.name) ? 'path' : o.query?.includes(p.name) || method === 'GET' ? 'query' : 'body';
  for (const name of inPath) if (!list.some((p) => p.name === name)) list.unshift({ name, type: name === 'repo_id' ? 'repo' : 'text', required: true, in: 'path' });
  for (const p of list) if (p.in === 'path') p.required = p.value === undefined;
  OPS.push({
    id, group, method, path, title: title[0], titleYue: title[1], params: list,
    risk: o.risk ?? (method === 'GET' ? 'read' : method === 'DELETE' ? 'delete' : 'change'),
    auth: o.auth ?? method !== 'GET', host: o.host ?? 'hub', as: o.as ?? 'json', paged: !!o.paged, note: o.note, form: !!o.form, ...(o.fixed ? { fixed: o.fixed } : {}), ...(o.whole ? { whole: o.whole } : {}),
  });
}

const RT = 'repo_type[model|dataset|space|kernel]=model';
const SORT = 'sort[trendingScore|likes|downloads|createdAt|lastModified]';
const R = '/api/{repo_type}s/{repo_id}';
const VIS = 'visibility[public|private|protected]';

// Account
op('whoami', 'account', 'GET /api/whoami-v2', ['Who the token belongs to', '個 token 屬於邊個'], [], { auth: true });
op('user.overview', 'account', 'GET /api/users/{username}/overview', ['About a person', '用戶簡介']);
op('user.followers', 'account', 'GET /api/users/{username}/followers', ['Followers of a person', '用戶嘅追蹤者'], [], { paged: true });
op('user.following', 'account', 'GET /api/users/{username}/following', ['Who a person follows', '用戶追蹤緊邊個'], [], { paged: true });
op('user.likes', 'account', 'GET /api/users/{username}/likes', ['What a person liked', '用戶讚過嘅嘢'], [], { paged: true });
op('org.overview', 'account', 'GET /api/organizations/{organization}/overview', ['About an organization', '組織簡介']);
op('org.members', 'account', 'GET /api/organizations/{organization}/members', ['Members of an organization', '組織成員'], ['email', 'limit:int'], { paged: true, note: 'An email finds a member only when its domain is one the organization has set as its own.' });
op('org.followers', 'account', 'GET /api/organizations/{organization}/followers', ['Followers of an organization', '組織嘅追蹤者'], [], { paged: true });
op('settings.repos', 'account', 'GET /api/settings/repositories', ['Your repositories and their storage', '你嘅倉庫同佔用空間'], [], { paged: true, auth: true });
op('org.repos', 'account', 'GET /api/organizations/{organization}/settings/repositories', ['Repositories and storage of an organization', '組織倉庫同佔用空間'], [], { paged: true, auth: true });
op('billing.credits', 'account', 'GET /api/settings/billing/credits', ['Your credit balance', '你嘅餘額'], [], { auth: true });
op('org.credits', 'account', 'GET /api/organizations/{organization}/billing/credits', ['Credit balance of an organization', '組織嘅餘額'], [], { auth: true });
op('org.usage.groups', 'account', 'GET /api/organizations/{organization}/billing/usage-by-resource-group', ['Spending by resource group', '每個資源組用咗幾多錢'], [], { auth: true });
op('org.usage.inference', 'account', 'GET /api/organizations/{organization}/billing/usage/inference', ['Use of Inference Providers in an organization', '組織用咗幾多推理'], ['startDate', 'endDate', 'limit:int'], { auth: true, paged: true, note: 'Dates look like 2026-09-01T00:00:00Z. Without them it is this month.' });
op('org.member.role', 'account', 'PUT /api/organizations/{organization}/members/{username}/role', ["Change a member's role", '改成員嘅角色'], ['role*[no_access|read|contributor|write|admin]', 'resourceGroups:json'], { note: 'The list of resource groups replaces the one before. Left empty, the person is taken out of every group.' });
op('org.member.kind', 'account', 'PUT /api/organizations/{organization}/members/{username}/account-type', ['Make a member an outside collaborator, or back', '轉成員做外部協作者，或者轉返'], ['accountType*[external|member]']);
op('org.tokens', 'account', 'GET /api/organizations/{organization}/settings/tokens', ['Tokens that can reach an organization', '掂到組織嘅 token'], ['q'], { auth: true, paged: true, note: 'q takes status:all to show revoked tokens too, or status:exempt.' });
op('org.token.revoke', 'account', 'POST /api/organizations/{organization}/settings/tokens/{token_id}/revoke', ['Shut a token out of an organization', '唔畀個 token 再掂組織'], [], { risk: 'delete', note: 'This cannot be undone. The token keeps working outside the organization.' });
op('org.audit', 'account', 'GET /api/organizations/{organization}/audit-log/export', ['Audit log of an organization', '組織嘅審計記錄'], [], { auth: true, note: 'Reading it is written down in the log too.' });
op('org.network', 'account', 'GET /api/organizations/{organization}/settings/network-security', ['Network rules of an organization', '組織嘅網絡規則'], [], { auth: true });
op('org.network.set', 'account', 'PATCH /api/organizations/{organization}/settings/network-security', ['Change the network rules of an organization', '改組織嘅網絡規則'], ['settings*:json'], { risk: 'share', whole: 'settings', note: 'Send only what should change, with the names the page shows. A wrong range of addresses can shut you out.' });
op('org.numbers', 'account', 'GET /api/organizations/{organization}/settings/publisher/analytics/export', ['Downloads of each repository by day', '每個倉庫每日下載數'], [], { auth: true, as: 'text' });
op('org.numbers.blog', 'account', 'GET /api/organizations/{organization}/settings/publisher/blog-analytics/export', ['Readers of each article by day', '每篇文章每日讀者數'], [], { auth: true, as: 'text' });
const SA = '/api/organizations/{organization}/service-accounts/{service_account_id}/trusted-publishers';
op('org.publishers', 'account', `GET ${SA}`, ['Trusted publishers of a service account', '服務帳戶嘅可信發佈者'], [], { auth: true });
op('org.publisher.add', 'account', `POST ${SA}`, ['Add a trusted publisher', '加可信發佈者'], ['publisher*:json'], { risk: 'share', whole: 'publisher', note: 'As Hugging Face describes it, with the issuer and the claims that must match. Anything that matches can act as this account.' });
op('org.publisher.delete', 'account', `DELETE ${SA}/{publisher_id}`, ['Remove a trusted publisher', '移除可信發佈者']);
op('zerogpu.quota', 'account', 'GET /api/spaces/zero-gpu/quota', ['Your ZeroGPU quota', '你嘅 ZeroGPU 配額'], [], { auth: true });

// Search
op('models.list', 'search', 'GET /api/models', ['Search models', '搜尋模型'], ['search', 'author', 'filter:list', 'pipeline_tag', 'apps:list', 'gated:bool', 'inference[warm]', 'inference_provider:list', 'num_parameters', SORT, 'limit:int=30', 'expand:list', 'full:bool', 'config:bool', 'cardData:bool'], { paged: true, note: 'num_parameters takes a range such as min:3B,max:24B.' });
op('datasets.list', 'search', 'GET /api/datasets', ['Search datasets', '搜尋數據集'], ['search', 'author', 'filter:list', 'gated:bool', SORT, 'limit:int=30', 'expand:list', 'full:bool'], { paged: true });
op('spaces.list', 'search', 'GET /api/spaces', ['Search Spaces', '搜尋 Space'], ['search', 'author', 'filter:list', 'datasets:list', 'models:list', 'linked:bool', 'sort[trendingScore|likes|createdAt|lastModified]', 'limit:int=30', 'expand:list', 'full:bool'], { paged: true });
op('spaces.semantic', 'search', 'GET /api/spaces/semantic-search', ['Find Spaces by what they do', '用描述搵 Space'], ['q*', 'filter:list', 'sdk:list', 'includeNonRunning:bool']);
op('spaces.templates', 'search', 'GET /api/spaces/templates', ['Space templates', 'Space 範本']);
op('models.tags', 'search', 'GET /api/models-tags-by-type', ['Every model tag', '所有模型標籤']);
op('datasets.tags', 'search', 'GET /api/datasets-tags-by-type', ['Every dataset tag', '所有數據集標籤']);
op('papers.search', 'search', 'GET /api/papers/search', ['Search papers', '搜尋論文'], ['q', 'limit:int=30']);
op('papers.daily', 'search', 'GET /api/daily_papers', ['Daily papers', '每日論文'], ['date:date', 'week', 'month', 'submitter', 'sort[publishedAt|trending]', 'p:int', 'limit:int=30']);
op('paper.info', 'search', 'GET /api/papers/{id}', ['About a paper', '論文資料']);
op('paper.read', 'search', 'GET /papers/{id}.md', ['Read a paper as Markdown', '用 Markdown 睇論文'], [], { as: 'text' });

// Repositories
op('repo.info', 'repo', `GET ${R}`, ['About a repository', '倉庫資料'], [RT, 'expand:list', 'blobs:bool', 'securityStatus:bool']);
op('repo.revision', 'repo', `GET ${R}/revision/{revision}`, ['About one revision', '某個版本嘅資料'], [RT, 'revision=main', 'expand:list', 'blobs:bool', 'securityStatus:bool']);
op('repo.create', 'repo', 'POST /api/repos/create', ['Create a repository', '開新倉庫'], ['name*', 'organization', 'type[model|dataset|space|kernel]=model', VIS, 'sdk[gradio|docker|static]', 'template', 'hardware', 'sleepTimeSeconds:int', 'resourceGroupId', 'region[us|eu]', 'secrets:json', 'variables:json'], { note: 'A Space needs an SDK. Paid hardware is charged while it runs.' });
op('repo.delete', 'repo', 'DELETE /api/repos/delete', ['Delete a repository', '刪除倉庫'], ['name*', 'organization', 'type[model|dataset|space]=model']);
op('repo.move', 'repo', 'POST /api/repos/move', ['Rename or transfer a repository', '改名或者轉移倉庫'], ['fromRepo*:repo', 'toRepo*:repo', 'type[model|dataset|space]=model']);
op('repo.settings', 'repo', `PUT ${R}/settings`, ['Change visibility or gating', '改公開程度或者存取限制'], [RT, VIS, 'gated[auto|manual|false]', 'discussionsDisabled:bool'], { risk: 'share' });
op('repo.duplicate', 'repo', `POST ${R}/duplicate`, ['Duplicate a repository', '複製倉庫'], [RT, 'repository*:repo', VIS, 'resourceGroupId', 'hardware', 'sleepTimeSeconds:int', 'secrets:json', 'variables:json'], { note: 'Paid hardware is charged while it runs.' });
op('repo.tree', 'repo', `GET ${R}/tree/{revision}/{path}`, ['Files in a folder', '資料夾入面嘅檔案'], [RT, 'revision=main', 'path=', 'recursive:bool', 'expand:bool', 'limit:int'], { paged: true });
op('repo.paths', 'repo', `POST ${R}/paths-info/{revision}`, ['Details of named files', '指定檔案嘅詳情'], [RT, 'revision=main', 'paths*:list', 'expand:bool'], { risk: 'read', auth: false });
op('repo.raw', 'repo', 'GET /{repo_prefix}{repo_id}/raw/{revision}/{path}', ['Read a text file', '讀文字檔'], ['repo_prefix=', 'revision=main', 'path*'], { as: 'text' });
op('repo.commits', 'repo', `GET ${R}/commits/{revision}`, ['Commit history', '提交紀錄'], [RT, 'revision=main', 'limit:int', 'p:int', 'expand[]:list'], { paged: true });
op('repo.refs', 'repo', `GET ${R}/refs`, ['Branches and tags', '分支同標籤'], [RT, 'include_prs:int']);
op('branch.create', 'repo', `POST ${R}/branch/{branch}`, ['Create a branch', '開分支'], [RT, 'startingPoint', 'emptyBranch:bool']);
op('branch.delete', 'repo', `DELETE ${R}/branch/{branch}`, ['Delete a branch', '刪除分支'], [RT]);
op('tag.create', 'repo', `POST ${R}/tag/{revision}`, ['Create a tag', '開標籤'], [RT, 'revision=main', 'tag*', 'message']);
op('tag.delete', 'repo', `DELETE ${R}/tag/{tag}`, ['Delete a tag', '刪除標籤'], [RT]);
op('repo.squash', 'repo', `POST ${R}/super-squash/{branch}`, ['Squash the whole history of a branch', '將分支歷史壓成一個提交'], [RT, 'branch=main', 'message*'], { risk: 'delete', note: 'The old commits cannot be brought back.' });
op('repo.likers', 'repo', `GET ${R}/likers`, ['Who liked it', '邊個讚過'], [RT, 'limit:int'], { paged: true });
op('repo.unlike', 'repo', `DELETE ${R}/like`, ['Take back your like', '收回讚好'], [RT], { risk: 'change' });
op('repo.access', 'repo', `GET ${R}/auth-check`, ['Check that you can open it', '睇下你開唔開到'], [RT]);
op('repo.accessWrite', 'repo', `GET ${R}/auth-check/write`, ['Check that you can change it', '睇下你改唔改到'], [RT], { auth: true });
op('repo.group', 'repo', `POST ${R}/resource-group`, ['Put it in a resource group', '放入資源組'], [RT, 'resourceGroupId'], { risk: 'share' });
op('lfs.list', 'repo', `GET ${R}/lfs-files`, ['Large files kept by the repository', '倉庫入面嘅大檔案'], [RT], { paged: true, auth: true });
op('lfs.delete', 'repo', `POST ${R}/lfs-files/batch`, ['Delete large files for good', '永久刪除大檔案'], [RT, 'deletions.sha*:list', 'deletions.rewriteHistory:bool=true'], { risk: 'delete' });
op('model.safetensors', 'repo', 'GET /api/models/{repo_id}/safetensors-metadata/{path}', ['Tensors in a safetensors file', 'safetensors 檔入面嘅張量'], ['path=model.safetensors']);
op('card.check', 'repo', 'POST /api/validate-yaml', ['Check the header of a card', '檢查簡介卡開頭'], ['repoType[model|dataset|space]=model', 'content*:long'], { risk: 'read', auth: false });

// Discussions and pull requests
const D = `${R}/discussions`;
op('discussions.list', 'community', `GET ${D}`, ['Discussions and pull requests', '討論同拉取請求'], [RT, 'type[all|discussion|pull_request]', 'status[all|open|closed]', 'author', 'p:int']);
op('discussion.get', 'community', `GET ${D}/{number}`, ['One discussion with its events', '一個討論同所有事件'], [RT, 'number*:int', 'diff:int']);
op('discussion.create', 'community', `POST ${D}`, ['Open a discussion or an empty pull request', '開討論或者空白拉取請求'], [RT, 'title*', 'description*:long', 'pullRequest:bool'], { risk: 'share' });
op('discussion.comment', 'community', `POST ${D}/{number}/comment`, ['Comment', '留言'], [RT, 'number*:int', 'comment*:long'], { risk: 'share' });
op('discussion.edit', 'community', `POST ${D}/{number}/comment/{comment_id}/edit`, ['Edit a comment', '改留言'], [RT, 'number*:int', 'content*:long'], { risk: 'share' });
op('discussion.hide', 'community', `POST ${D}/{number}/comment/{comment_id}/hide`, ['Hide a comment', '收埋留言'], [RT, 'number*:int'], { risk: 'delete', note: 'Hiding a comment cannot be undone.' });
op('discussion.title', 'community', `POST ${D}/{number}/title`, ['Rename a discussion', '改討論標題'], [RT, 'number*:int', 'title*'], { risk: 'share' });
op('discussion.status', 'community', `POST ${D}/{number}/status`, ['Close or reopen', '關閉或者重開'], [RT, 'number*:int', 'status*[open|closed]', 'comment:long'], { risk: 'share' });
op('discussion.merge', 'community', `POST ${D}/{number}/merge`, ['Merge a pull request', '合併拉取請求'], [RT, 'number*:int', 'comment:long'], { risk: 'share' });

// Gated access
op('access.list', 'access', `GET ${R}/user-access-request/{status}`, ['Access requests', '存取申請'], [RT, 'status[pending|accepted|rejected]=pending'], { paged: true, auth: true });
op('access.handle', 'access', `POST ${R}/user-access-request/handle`, ['Answer an access request', '處理存取申請'], [RT, 'status*[accepted|rejected|pending]', 'user', 'requestId', 'rejectionReason'], { risk: 'share' });
op('access.grant', 'access', `POST ${R}/user-access-request/grant`, ['Give a person access', '畀人存取'], [RT, 'user*'], { risk: 'share' });

// Collections
op('collections.list', 'collections', 'GET /api/collections', ['Search collections', '搜尋收藏'], ['owner:list', 'item:list', 'q', 'sort[trending|lastModified|upvotes]', 'limit:int=30'], { paged: true });
op('collection.get', 'collections', 'GET /api/collections/{slug}', ['Open a collection', '打開收藏']);
op('collection.create', 'collections', 'POST /api/collections', ['Create a collection', '開新收藏'], ['title*', 'namespace*', 'description', 'private:bool', 'resourceGroupId']);
op('collection.update', 'collections', 'PATCH /api/collections/{slug}', ['Change a collection', '改收藏'], ['title', 'description', 'position:int', 'private:bool', 'theme[orange|blue|green|purple|pink|indigo]'], { risk: 'share' });
op('collection.delete', 'collections', 'DELETE /api/collections/{slug}', ['Delete a collection', '刪除收藏']);
op('collection.add', 'collections', 'POST /api/collections/{slug}/items', ['Add to a collection', '加入收藏'], ['item.id*', 'item.type*[model|dataset|space|paper|collection|bucket]', 'note']);
op('collection.item', 'collections', 'PATCH /api/collections/{slug}/items/{item_id}', ['Change a note or the order', '改備註或者次序'], ['note', 'position:int']);
op('collection.remove', 'collections', 'DELETE /api/collections/{slug}/items/{item_id}', ['Take out of a collection', '由收藏攞走'], [], { risk: 'change' });

// Spaces
const S = '/api/spaces/{repo_id}';
op('space.runtime', 'spaces', `GET ${S}/runtime`, ['Is it running, and on what', '行緊未、用咩硬件']);
op('space.restart', 'spaces', `POST ${S}/restart`, ['Restart a Space', '重開 Space'], ['factory:bool'], { query: ['factory'] });
op('space.pause', 'spaces', `POST ${S}/pause`, ['Pause a Space', '暫停 Space']);
op('space.hardware', 'spaces', `POST ${S}/hardware`, ['Change the hardware', '換硬件'], ['flavor*', 'sleepTimeSeconds:int'], { risk: 'cost' });
op('space.sleep', 'spaces', `POST ${S}/sleeptime`, ['Set when it goes to sleep', '設定幾時休眠'], ['seconds*:int']);
op('space.variables', 'spaces', `GET ${S}/variables`, ['Variables', '變數'], [], { auth: true });
op('space.variable.set', 'spaces', `POST ${S}/variables`, ['Add or change a variable', '加或者改變數'], ['key*', 'value*', 'description']);
op('space.variable.delete', 'spaces', `DELETE ${S}/variables`, ['Delete a variable', '刪除變數'], ['key*']);
op('space.secrets', 'spaces', `GET ${S}/secrets`, ['Names of the secrets', '秘密嘅名'], [], { auth: true });
op('space.secret.set', 'spaces', `POST ${S}/secrets`, ['Add or change a secret', '加或者改秘密'], ['key*', 'value*:secret', 'description']);
op('space.secret.delete', 'spaces', `DELETE ${S}/secrets`, ['Delete a secret', '刪除秘密'], ['key*']);
op('space.volumes', 'spaces', `PUT ${S}/volumes`, ['Set the mounted volumes', '設定掛載嘅儲存'], ['volumes*:json']);
op('space.volumes.delete', 'spaces', `DELETE ${S}/volumes`, ['Take every volume off', '卸走所有儲存']);
op('space.devmode', 'spaces', `POST ${S}/dev-mode`, ['Turn dev mode on or off', '開關開發模式'], ['enabled*:bool']);
op('space.hardwareList', 'spaces', 'GET /api/spaces/hardware', ['Hardware for Spaces and its price', 'Space 硬件同價錢']);

// Jobs
const J = '/api/jobs/{namespace}';
const SPEC = ['dockerImage', 'spaceId', 'command:list', 'environment:map', 'secrets:map', 'flavor=cpu-basic', 'timeoutSeconds:int', 'attempts:int', 'labels:map', 'volumes:json', 'expose:json', 'resourceGroupId'];
op('jobs.hardware', 'jobs', 'GET /api/jobs/hardware', ['Hardware for jobs and its price', '工作硬件同價錢']);
op('jobs.list', 'jobs', `GET ${J}`, ['Your jobs', '你嘅工作'], ['namespace=me', 'stage:list', 'label:list'], { paged: true, auth: true });
op('job.run', 'jobs', `POST ${J}`, ['Run a job', '開工作'], ['namespace=me', ...SPEC, 'arguments:list'], { risk: 'cost' });
op('job.get', 'jobs', `GET ${J}/{job_id}`, ['One job', '一個工作'], ['namespace=me'], { auth: true });
op('job.rerun', 'jobs', `POST ${J}/{job_id}/duplicate`, ['Run a job again', '再行一次'], ['namespace=me'], { risk: 'cost' });
op('job.cancel', 'jobs', `POST ${J}/{job_id}/cancel`, ['Stop a job', '停工作'], ['namespace=me']);
op('job.labels', 'jobs', `PUT ${J}/{job_id}/labels`, ['Change the labels of a job', '改工作標籤'], ['namespace=me', 'labels*:map']);
op('job.expose', 'jobs', `PUT ${J}/{job_id}/expose`, ['Change the open ports of a job', '改工作開放嘅連接埠'], ['namespace=me', 'ports:json', 'portsPublic:json'], { risk: 'share' });
const C = '/api/scheduled-jobs/{namespace}';
op('schedules.list', 'jobs', `GET ${C}`, ['Scheduled jobs', '定時工作'], ['namespace=me', 'label'], { auth: true });
op('schedule.create', 'jobs', `POST ${C}`, ['Schedule a job', '安排定時工作'], ['namespace=me', 'schedule*', 'suspend:bool', 'concurrency:bool', ...SPEC.map((s) => `jobSpec.${s}`), 'jobSpec.arguments:list'], { risk: 'cost', note: 'schedule takes @hourly, @daily, @weekly, @monthly or a cron line such as 0 9 * * 1.' });
op('schedule.get', 'jobs', `GET ${C}/{schedule_id}`, ['One scheduled job', '一個定時工作'], ['namespace=me'], { auth: true });
op('schedule.delete', 'jobs', `DELETE ${C}/{schedule_id}`, ['Delete a scheduled job', '刪除定時工作'], ['namespace=me']);
op('schedule.suspend', 'jobs', `POST ${C}/{schedule_id}/suspend`, ['Pause a scheduled job', '暫停定時工作'], ['namespace=me']);
op('schedule.resume', 'jobs', `POST ${C}/{schedule_id}/resume`, ['Resume a scheduled job', '恢復定時工作'], ['namespace=me'], { risk: 'cost' });
op('schedule.run', 'jobs', `POST ${C}/{schedule_id}/run`, ['Run a scheduled job now', '即刻行定時工作'], ['namespace=me'], { risk: 'cost' });
op('schedule.change', 'jobs', `POST ${C}/{schedule_id}/schedule`, ['Change when it runs', '改運行時間'], ['namespace=me', 'schedule*']);
op('schedule.labels', 'jobs', `PUT ${C}/{schedule_id}/labels`, ['Change the labels of a scheduled job', '改定時工作標籤'], ['namespace=me', 'labels*:map']);

// Buckets
const B = '/api/buckets/{bucket_id}';
op('container.create', 'repo', 'POST /api/containers/{container_id}', ['Create a container repository', '開新 container 倉庫'], ['container_id*:repo', 'private:bool=true', 'description', 'resourceGroupId'], { auth: true });
op('container.group', 'repo', 'POST /api/containers/{container_id}/resource-group', ['Put a container in a resource group', '將 container 放入資源組'], ['container_id*:repo', 'resourceGroupId*'], { auth: true });
op('buckets.list', 'buckets', 'GET /api/buckets/{namespace}', ['Your buckets', '你嘅儲存桶'], ['namespace=me', 'search'], { paged: true, auth: true });
op('bucket.get', 'buckets', `GET ${B}`, ['About a bucket', '儲存桶資料'], ['bucket_id*:repo']);
op('bucket.create', 'buckets', `POST ${B}`, ['Create a bucket', '開儲存桶'], ['bucket_id*:repo', 'visibility[public|private]=private', 'description', 'region[us|eu]', 'resourceGroupId'], { note: 'Storage above your plan is charged.' });
op('bucket.settings', 'buckets', `PUT ${B}/settings`, ['Change a bucket', '改儲存桶'], ['bucket_id*:repo', 'private:bool', 'description'], { risk: 'share' });
op('bucket.delete', 'buckets', `DELETE ${B}`, ['Delete a bucket', '刪除儲存桶'], ['bucket_id*:repo']);
op('bucket.tree', 'buckets', `GET ${B}/tree/{prefix}`, ['Files in a bucket', '儲存桶入面嘅檔案'], ['bucket_id*:repo', 'prefix=', 'recursive:bool'], { paged: true });
op('bucket.paths', 'buckets', `POST ${B}/paths-info`, ['Details of named files in a bucket', '儲存桶指定檔案嘅詳情'], ['bucket_id*:repo', 'paths*:list'], { risk: 'read', auth: false });

// Webhooks
op('webhooks.list', 'webhooks', 'GET /api/settings/webhooks', ['Your webhooks', '你嘅 webhook'], [], { auth: true });
op('webhook.get', 'webhooks', 'GET /api/settings/webhooks/{webhook_id}', ['One webhook', '一個 webhook'], [], { auth: true });
const HOOK = ['url', 'jobSourceId', 'watched*:json', 'domains*:list=repo,discussions', 'secret:secret'];
op('webhook.create', 'webhooks', 'POST /api/settings/webhooks', ['Create a webhook', '開 webhook'], HOOK, { note: 'watched is a list such as [{"type":"user","name":"me"}].' });
op('webhook.update', 'webhooks', 'POST /api/settings/webhooks/{webhook_id}', ['Change a webhook', '改 webhook'], HOOK);
op('webhook.enable', 'webhooks', 'POST /api/settings/webhooks/{webhook_id}/enable', ['Turn a webhook on', '開啟 webhook']);
op('webhook.disable', 'webhooks', 'POST /api/settings/webhooks/{webhook_id}/disable', ['Turn a webhook off', '關閉 webhook']);
op('webhook.delete', 'webhooks', 'DELETE /api/settings/webhooks/{webhook_id}', ['Delete a webhook', '刪除 webhook']);

// Inference Endpoints
const E = '/endpoint/{namespace}';
const EP = { host: 'endpoints', auth: true };
const SHAPE = ['compute.accelerator[cpu|gpu|neuron]', 'compute.instanceType', 'compute.instanceSize', 'compute.scaling.minReplica:int', 'compute.scaling.maxReplica:int', 'compute.scaling.scaleToZeroTimeout:int', 'compute.scaling.measure.pendingRequests:number', 'compute.scaling.measure.hardwareUsage:number', 'compute.geoRegion[us|eu]', 'model.repository', 'model.framework[pytorch|custom|llamacpp]', 'model.revision', 'model.task', 'model.image:json', 'model.env:map', 'model.secrets:map', 'model.command:list', 'model.args:list', 'tags:list'];
op('endpoints.list', 'endpoints', `GET ${E}`, ['Your Inference Endpoints', '你嘅推理端點'], [], EP);
op('endpoint.get', 'endpoints', `GET ${E}/{name}`, ['One endpoint', '一個端點'], [], EP);
op('endpoint.create', 'endpoints', `POST ${E}`, ['Create an endpoint', '開端點'], ['name*', 'type*[authenticated|public|private]=authenticated', 'provider.vendor', 'provider.region', 'privateService.accountId', 'privateService.region[us-east-1|eu-west-1]', 'route.domain', 'route.path', 'cacheHttpResponses:bool', ...SHAPE], { ...EP, risk: 'cost' });
op('endpoint.update', 'endpoints', `PUT ${E}/{name}`, ['Change an endpoint', '改端點'], SHAPE, { ...EP, risk: 'cost' });
op('endpoint.pause', 'endpoints', `POST ${E}/{name}/pause`, ['Pause an endpoint', '暫停端點'], [], EP);
op('endpoint.resume', 'endpoints', `POST ${E}/{name}/resume`, ['Resume an endpoint', '恢復端點'], [], { ...EP, risk: 'cost' });
op('endpoint.zero', 'endpoints', `POST ${E}/{name}/scale-to-zero`, ['Scale an endpoint to zero', '端點縮到零'], [], EP);
op('endpoint.delete', 'endpoints', `DELETE ${E}/{name}`, ['Delete an endpoint', '刪除端點'], [], EP);
op('endpoints.compute', 'endpoints', 'GET /compute/{namespace}', ['Hardware for endpoints and its price', '端點硬件同價錢'], [], EP);
op('endpoints.catalog', 'endpoints', 'GET /list', ['Ready-made endpoints', '現成端點'], ['search', 'task', 'accelerator[cpu|gpu|neuron]', 'engine[vllm|sglang|llamacpp|tei]', 'license', 'limit:int'], { host: 'catalog' });
op('endpoint.ready', 'endpoints', 'POST /recipe/{recipe_id}/deploy', ['Start a ready-made endpoint', '開一個現成端點'], ['namespace*', 'config.name'], { host: 'catalog', auth: true, risk: 'cost' });

// Resource groups
const G = '/api/organizations/{organization}/resource-groups';
op('groups.list', 'groups', `GET ${G}`, ['Resource groups', '資源組'], [], { auth: true });
op('group.get', 'groups', `GET ${G}/{group_id}`, ['One resource group', '一個資源組'], [], { auth: true });
op('group.create', 'groups', `POST ${G}`, ['Create a resource group', '開資源組'], ['name*', 'description', 'users:json', 'repos:json', 'autoJoin:json'], { risk: 'share' });
op('group.update', 'groups', `PATCH ${G}/{group_id}`, ['Change a resource group', '改資源組'], ['name', 'description', 'spendLimits:json']);
op('group.delete', 'groups', `DELETE ${G}/{group_id}`, ['Delete a resource group', '刪除資源組']);
op('group.people.add', 'groups', `POST ${G}/{group_id}/users`, ['Add members to a resource group', '加成員入資源組'], ['users*:json'], { risk: 'share', note: 'A list such as [{"user": "ana", "role": "read"}]. Everyone in it must already be in the organization.' });
op('group.join', 'groups', `POST ${G}/{group_id}/settings`, ['Let members join a resource group by themselves', '畀成員自動入資源組'], ['autoJoin.enabled*:bool', 'autoJoin.role[read|contributor|write|admin|inherit]', 'autoJoin.scope[read_plus|all]'], { note: 'Turning it on adds the members there are now at once. Turning it off takes nobody out.' });
op('group.invite', 'groups', `POST ${G}/{group_id}/invite`, ['Invite someone from outside', '邀請外面嘅人'], ['username*', 'role*[read|write]'], { risk: 'cost', note: 'The person gets an email, and counts as a paid seat of the organization once they join.' });
op('group.invitations', 'groups', `GET ${G}/{group_id}/invitations`, ['Invitations not yet answered', '未回覆嘅邀請'], [], { auth: true });
op('group.invitation.resend', 'groups', `POST ${G}/{group_id}/invitation/{invitation_id}/resend`, ['Send an invitation again', '再寄邀請'], [], { risk: 'share' });
op('group.invitation.delete', 'groups', `DELETE ${G}/{group_id}/invitation/{invitation_id}`, ['Take back an invitation', '收回邀請']);
op('groups.settings', 'groups', `GET ${G}/settings`, ['Rules for resource groups', '資源組嘅規則'], [], { auth: true });
op('groups.settings.set', 'groups', `POST ${G}/settings`, ['Change the rules for resource groups', '改資源組嘅規則'], ['allowExternalInvites:bool', 'minRoleToCreate[admin|write|contributor|read]']);
const SG = '/api/organizations/{organization}/scim-groups/{scim_group_id}/resource-groups/{group_id}';
op('group.scim', 'groups', `PUT ${SG}`, ['Tie a SCIM group to a resource group', '將 SCIM 組連去資源組'], ['role*[no_access|read|contributor|write|admin|inherit]']);
op('group.scim.delete', 'groups', `DELETE ${SG}`, ['Untie a SCIM group', '解除 SCIM 組']);
const ITEM = 'item_type*[models|datasets|spaces|buckets|containers|collections|blog]';
op('group.put', 'groups', 'POST /api/{item_type}/{item_id}/resource-group', ['Put something in a resource group', '擺嘢入資源組'], [ITEM, 'item_id*:repo', 'resourceGroupId*'], { note: 'A thing is in one group at most. It leaves the one it was in.' });
op('group.take', 'groups', 'POST /api/{item_type}/{item_id}/resource-group', ['Take something out of its resource group', '由資源組攞嘢出嚟'], [ITEM, 'item_id*:repo'], { fixed: { resourceGroupId: null } });

// Dataset viewer
const V = { host: 'viewer' };
op('viewer.valid', 'viewer', 'GET /is-valid', ['What the viewer can show', '檢視器睇到啲乜'], ['dataset*:repo'], V);
op('viewer.splits', 'viewer', 'GET /splits', ['Subsets and splits', '子集同分割'], ['dataset*:repo', 'config'], V);
op('viewer.first', 'viewer', 'GET /first-rows', ['First rows', '頭幾行'], ['dataset*:repo', 'config*', 'split*'], V);
op('viewer.rows', 'viewer', 'GET /rows', ['Rows', '資料行'], ['dataset*:repo', 'config*', 'split*', 'offset:int=0', 'length:int=100'], V);
op('viewer.search', 'viewer', 'GET /search', ['Search in the rows', '喺資料行搜尋'], ['dataset*:repo', 'config*', 'split*', 'query*', 'offset:int=0', 'length:int=100'], V);
op('viewer.filter', 'viewer', 'GET /filter', ['Filter the rows', '篩選資料行'], ['dataset*:repo', 'config*', 'split*', 'where', 'orderby', 'offset:int=0', 'length:int=100'], { ...V, note: 'where takes conditions such as "age">30 AND "city"=\'Paris\'.' });
op('viewer.parquet', 'viewer', 'GET /parquet', ['Parquet files', 'Parquet 檔'], ['dataset*:repo', 'config', 'split'], V);
op('viewer.size', 'viewer', 'GET /size', ['Rows and bytes', '行數同大小'], ['dataset*:repo', 'config', 'split'], V);
op('viewer.info', 'viewer', 'GET /info', ['Columns and their types', '欄同類型'], ['dataset*:repo', 'config'], V);
op('viewer.statistics', 'viewer', 'GET /statistics', ['Statistics of each column', '每欄統計'], ['dataset*:repo', 'config*', 'split*'], V);
op('viewer.croissant', 'viewer', 'GET /croissant-crumbs', ['Croissant metadata', 'Croissant 資料'], ['dataset*:repo'], V);
op('dataset.leaderboard', 'viewer', 'GET /api/datasets/{repo_id}/leaderboard', ['Leaderboard of a benchmark', '基準測試排行榜'], ['base_model:bool']);

// Inference Providers
op('router.models', 'inference', 'GET /v1/models', ['Chat models and who serves them', '對話模型同提供者'], [], { host: 'router' });

export const GROUPS = {
  account: ['Account', '帳戶'], search: ['Search', '搜尋'], repo: ['Repositories', '倉庫'], community: ['Discussions', '討論'], access: ['Gated access', '存取申請'],
  collections: ['Collections', '收藏'], spaces: ['Spaces', 'Spaces'], jobs: ['Jobs', '工作'], buckets: ['Buckets', '儲存桶'], webhooks: ['Webhooks', 'Webhooks'],
  endpoints: ['Inference Endpoints', '推理端點'], groups: ['Resource groups', '資源組'], viewer: ['Dataset viewer', '數據集檢視'], inference: ['Inference Providers', '推理提供者'], live: ['Live list from Hugging Face', 'Hugging Face 即時清單'],
};

export const byId = (id) => OPS.find((o) => o.id === id);
