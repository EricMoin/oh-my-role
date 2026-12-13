/** Offline contracts against the sibling rolebox checkout's graph v3 outcome protocol; scripted dispatch, no model calls. */
import { afterEach, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const rolebox = resolve(process.env.ROLEBOX_ROOT ?? process.env.ROLEBOX_DIR ?? resolve(root, '../rolebox'));
const load = (path: string) => import(pathToFileURL(resolve(rolebox, path)).href);
const { discoverRoles } = await load('src/loader/role-loader.ts');
const { resolveSkills } = await load('src/resolver/skill-resolver.ts');
const { resolveAllRoles } = await load('src/resolver/orchestrator.ts');
const { createLoadReferenceTool } = await load('src/asset/reference-tool.ts');
const { createLoadRoleSkillTool } = await load('src/asset/skill-tool.ts');
const { buildDeclaredOutcomeGraph } = await load('src/graph/tools/declare-graph.ts');
const { createGraphToolSet } = await load('src/graph/tools/graph-tools.ts');
const { createOutcomeGraphTools } = await load('src/graph/tools/index.ts');
const { OutcomeHost } = await load('src/graph/host/outcome-host.ts');
const { createValidatorRegistry } = await load('src/graph/outcome/validators.ts');

const examples = JSON.parse(readFileSync(resolve(root, 'roles/ai-designer/references/graph-examples.json'), 'utf8'));
const globalSkillsDir = resolve(root, '__no_global_skills__');
const roles = await discoverRoles(resolve(root, 'roles'));
const [aiDesigner] = await resolveAllRoles(new Map([['ai-designer', roles.get('ai-designer')]]), {
  roleboxDir: resolve(root, 'roles'), globalSkillsDir,
  configDir: resolve(root, '__no_global_config__'), builtinDir: resolve(rolebox, 'functions'),
  roleFunctionsMap: new Map(),
});
const agents: any[] = [];
(function visit(agent: any) { agents.push(agent); (agent.subagents ?? []).forEach(visit); })(aiDesigner);
const specialists = agents.filter(agent => agent.id !== 'ai-designer');
const agentIds = agents.map(agent => agent.id);
const specialistDir = (agent: any) =>
  resolve(root, 'roles/ai-designer/subagents', String(agent.config.name).toLowerCase().replaceAll(' ', '-'));

const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

/** A host with scripted dispatch: nothing runs, every delivery is recorded and confirmed in-process. */
async function rig(declaration: any, options: { expectStart?: 'started' | 'refused' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-designer-v3-'));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const deliveries: any[] = [];
  const validators = createValidatorRegistry([]);
  let host: any;
  host = OutcomeHost.open({
    workspaceDir: dir, storeRoot: join(dir, 'host-store'), validators,
    declareInvocationIdentity: false,
    workerSessionOf: (execution: any) => execution.executionId,
    deliver(request: any, effect: any) {
      deliveries.push(request);
      host.confirmExecution(effect, { executionId: `worker:${request.attemptId}` });
    },
  });
  cleanups.push(() => host.close());
  const toolset = createGraphToolSet({
    stateDir: dir, credentialIsolation: host.credentialIsolation,
    hostIdentity: host.workerIdentity, outcomeDispatch: host.dispatch,
    outcomeValidators: validators, outcomeArtifactRoot: dir,
    onGraphDeclared: (id: string, sessionId: string, agent: string) => host.startDeclaredGraph(id, { sessionId, agent }),
  });
  const tools = host.bindTools(createOutcomeGraphTools(toolset));
  const call = async (tool: string, args: any, sessionID = 'ai-designer-session') => {
    const raw = await tools[tool].execute(args, {
      sessionID, messageID: 'm1', agent: sessionID === 'ai-designer-session' ? 'ai-designer' : 'worker',
      directory: dir, worktree: dir, abort: new AbortController().signal,
      metadata() {}, async ask() {},
    });
    return JSON.parse(String(raw));
  };
  const declared = await call('graph_declare', { declaration });
  expect(declared.persisted).toBe(true);
  expect(declared.start.kind).toBe(options.expectStart ?? 'started');
  const submit = (index: number, outcome_id: string, data: any) => {
    const request = deliveries[index];
    return call('graph_submit_outcome', {
      graph_id: request.graphId, node_id: request.nodeId, outcome_id,
      credential: request.credential, data,
    }, `worker:${request.attemptId}`);
  };
  // Committed effects are drained through the same declaration entry, exactly like a live director.
  const drain = (plan = declaration) => call('graph_declare', { declaration: plan });
  const status = (graphId = declaration.name) => call('graph_status', {
    graph_id: graphId, scope: 'all', format: 'json', include_output: true, include_history: true,
  });
  return { deliveries, submit, status, call, declared, drain };
}

const report = (gate: string, outcome: string, revision = 0) => ({
  schema_version: 1, gate, outcome, revision, design_state: { revision }, unresolved: [], notes: [],
});

test('the shipped role resolves from roles/ with four specialists and each resolves its own declared skills', async () => {
  expect(aiDesigner.id).toBe('ai-designer');
  expect(specialists).toHaveLength(4);
  expect(specialists.map(agent => agent.id).sort()).toEqual([
    'ai-designer--context-researcher', 'ai-designer--design',
    'ai-designer--intake-strategist', 'ai-designer--review',
  ]);
  const targets: [any, string][] = [
    [aiDesigner, resolve(root, 'roles/ai-designer')],
    ...specialists.map((agent): [any, string] => [agent, specialistDir(agent)]),
  ];
  for (const [agent, dir] of targets) {
    expect(existsSync(dir)).toBe(true);
    expect(agent.config.functions ?? []).toEqual([]);
    const declared: string[] = agent.config.skills;
    expect(declared.length).toBeGreaterThan(0);
    const skills = await resolveSkills(declared, dir, globalSkillsDir);
    expect(skills.map((skill: any) => skill.name).sort()).toEqual([...declared].sort());
    // Every skill came from this agent's own directory, and the same ids resolve to nothing anywhere else.
    for (const skill of skills) expect(resolve(skill.filePath).startsWith(dir + sep)).toBe(true);
    expect(await resolveSkills(declared, globalSkillsDir, globalSkillsDir)).toEqual([]);
  }
});

test.each([
  'theory/color-composition', 'theory/visual-restraint', 'theory/visual-design',
  'theory/interface-relationships', 'theory/icons-and-artwork', 'theory/work-continuity',
  'theory/interaction-design', 'theory/task-flow-review', 'templates/visual-spec',
])(
  'the director can supply %s and the visual workers can load it outside the role repository',
  async name => {
    const roleDir = resolve(root, 'roles/ai-designer');
    const stagedInstructions = readFileSync(resolve(roleDir, 'skills/ai-designer-director/SKILL.md'), 'utf8');
    expect(stagedInstructions).toContain(name);
    const loader = createLoadReferenceTool([aiDesigner]);
    const path = resolve(roleDir, 'references', `${name}.md`);
    const content = readFileSync(path, 'utf8');
    for (const agent of ['ai-designer', 'ai-designer--design', 'ai-designer--review']) {
      const result = await loader.execute({ name }, { agent, directory: tmpdir() });
      expect(result).toMatchObject({ metadata: { payload: { name, path, content } } });
    }
  },
);

test('refocusing an invalid input retains the error border token in both themes', () => {
  const path = resolve(root, 'roles/ai-designer/references/theory/default-design-system.md');
  const sections = readFileSync(path, 'utf8').split(/^#{1,6} /m);
  for (const heading of ['Input States', 'Input Dark Mode States']) {
    const section = sections.find(text => text.startsWith(`${heading}\n`)) ?? '';
    const borders = new Map<string, string>();
    for (const [, state, token] of section.matchAll(/^\|\s*(Focus|Error|Error \+ focus)\s*\|\s*`([^`\n]+)`/gm)) {
      borders.set(state, token);
    }
    expect(borders.size, heading).toBe(3);
    expect(borders.get('Error + focus'), heading).toBe(borders.get('Error'));
    expect(borders.get('Error + focus'), heading).not.toBe(borders.get('Focus'));
  }
});

test('the declaring session owns graphs while every specialist only submits and works', () => {
  expect(aiDesigner.config.tools).toMatchObject({
    graph_declare: true, graph_control: true, graph_status: true, graph_audit: true,
    graph_submit_outcome: false,
    Write: false, Edit: false, Bash: false,
  });
  expect(aiDesigner.config.tools.graph_worker_exec).toBeUndefined();
  for (const agent of specialists) {
    expect(agent.config.tools.graph_worker_exec).toBeUndefined();
    expect(agent.config.prompt).not.toMatch(/graph_submit_outcome|attempt credential|Never declare/);
    expect(agent.config.tools).toMatchObject({
      graph_declare: false, graph_control: false, graph_status: false, graph_audit: false,
      graph_submit_outcome: true, Bash: true,
    });
  }
  const design = specialists.find(agent => agent.id === 'ai-designer--design')!;
  expect(design.config.tools).toMatchObject({ Write: true, Edit: true, Bash: true });
  for (const id of ['ai-designer--intake-strategist', 'ai-designer--context-researcher', 'ai-designer--review']) {
    const agent = specialists.find(candidate => candidate.id === id)!;
    expect(agent.config.tools).toMatchObject({ Write: false, Edit: false, Bash: true });
  }
});

const codexMappingPath = 'src/platform/adapters/codex/installation/agents.ts';
test.skipIf(!existsSync(resolve(rolebox, codexMappingPath)))('Codex disables the director shell and preserves the Design shell', async () => {
  const { collectCodexAgentDescriptors } = await load(codexMappingPath);
  const descriptors = collectCodexAgentDescriptors([aiDesigner]).agents;
  const director = descriptors.find((agent: any) => agent.roleId === 'ai-designer');
  const design = descriptors.find((agent: any) => agent.roleId === 'ai-designer--design');
  expect(director.features?.shell_tool).toBe(false);
  expect(design.features?.shell_tool).toBeUndefined();
});

test('design gates retain visual acceptance and escalate missing delivered evidence', () => {
  const contract = readFileSync(resolve(root, 'roles/ai-designer/references/gate-contract.md'), 'utf8');
  expect(contract).toContain('delivered upstream result manifest');
  expect(contract).toContain('return `escalate` with the missing evidence');
  expect(contract).not.toMatch(/graph_status|graph_submit_outcome|attempt credential/);
  expect(contract).toContain('Visual Checks');
  expect(contract).toContain('Preservation Check');
  expect(contract).toContain('stable ID, severity, location, evidence, fix target, and acceptance check');
});

test.each(['design', 'review'])('%s can open its full gate skill from an unrelated workspace', async gate => {
  const worker = specialists.find(agent => agent.id === `ai-designer--${gate}`)!;
  const name = `ai-designer-${gate}-gate`;
  expect(worker.config.prompt).toMatch(new RegExp(`read your full ${name}`, 'i'));
  const loader = createLoadRoleSkillTool([aiDesigner]);
  const result = await loader.execute({ name }, { agent: worker.id, directory: tmpdir() });
  const path = resolve(specialistDir(worker), 'skills', name, 'SKILL.md');
  const content = readFileSync(path, 'utf8');
  expect(result.metadata.payload).toMatchObject({ name, path, content });
  expect(content).toContain('## Pass Criteria');
  expect(content).toContain('Evidence: current artifact revision');
  expect(content).toContain(`Theory Applied: ${name} rule applied`);
});

test('the director receives an independent whole-deliverable review under the shared contract', async () => {
  const roleDir = resolve(root, 'roles/ai-designer');
  const director = readFileSync(resolve(roleDir, 'skills/ai-designer-director/SKILL.md'), 'utf8');
  expect(aiDesigner.config.prompt).toContain('ai-designer-director');
  expect(director).toContain('gate-contract');
  const loader = createLoadReferenceTool([aiDesigner]);
  for (const agent of ['ai-designer', 'ai-designer--design', 'ai-designer--review']) {
    const result = await loader.execute({ name: 'gate-contract' }, { agent, directory: tmpdir() });
    const contract = result.metadata.payload.content;
    expect(contract).toMatch(/^## Whole-deliverable review$/m);
    expect(contract).toMatch(/Review submits `revise` for any confirmed in-scope defect/);
    expect(contract).toMatch(/Review submits `pass` only with an empty `unresolved`/);
  }
  expect(director).toContain('`unresolved` is empty');
  expect(director).toMatch(/report and `notes` contain no pending fixes or missing required checks/);
});

test('routing instructions cannot return an artifact task to the director for writing or self-review', () => {
  const roleDir = resolve(root, 'roles/ai-designer');
  const intake = specialists.find(agent => agent.id === 'ai-designer--intake-strategist')!;
  const routing = [
    aiDesigner.config.prompt, intake.config.prompt,
    readFileSync(resolve(roleDir, 'skills/ai-designer-director/SKILL.md'), 'utf8'),
    readFileSync(resolve(specialistDir(intake), 'skills/ai-designer-intake-gate/SKILL.md'), 'utf8'),
  ].join('\n').toLowerCase();
  expect(aiDesigner.config.prompt).toMatch(/every creation, edit and repair to the Design specialist/i);
  expect(aiDesigner.config.prompt).toMatch(/critique of an existing artifact directly to Review/i);
  for (const oldRoute of [
    'small local edit directly', 'no further gates, director handles directly',
    'apply the same gates sequentially in the current session', 'perform the same review yourself',
  ]) expect(routing.includes(oldRoute), oldRoute).toBe(false);
});

test('shipped gate instructions do not waive lower-severity defects or hand off an exhausted draft', () => {
  const roleDir = resolve(root, 'roles/ai-designer');
  const assets = [
    'PROMPT.md', 'skills/ai-designer-director/SKILL.md', 'references/gate-contract.md',
    'subagents/review/role.yaml',
    'subagents/design/skills/ai-designer-design-gate/SKILL.md',
    'subagents/review/skills/ai-designer-review-gate/SKILL.md',
    'references/theory/core-principles.md', 'references/catalogs/anti-patterns.md',
  ];
  const previousWaivers = [
    /unaccepted High/i, /Medium \(flag, don't block\)/i, /Medium issues are noted but do not block/i,
    /Medium\*\*: Nonblocking visual or usability improvements/i, /Medium: flag for improvement, do not block/i,
    /deliver (?:an honest|it as an unverified) draft/i,
  ];
  for (const asset of assets) {
    const instructions = readFileSync(resolve(roleDir, asset), 'utf8');
    for (const waiver of previousWaivers) expect(instructions, asset).not.toMatch(waiver);
  }
});

test.each([
  { field: 'Visual Checks', categories: ['palette', 'copy and information structure', 'typography and spacing', 'cards/stripes'] },
  { field: 'UX Checks', categories: ['task-specific questions', 'task flow', 'action coverage', 'motion feedback'] },
])('design and review report the same $field as the shared contract', ({ field, categories }) => {
  const roleDir = resolve(root, 'roles/ai-designer');
  const reports = [
    'references/gate-contract.md',
    'subagents/design/skills/ai-designer-design-gate/SKILL.md',
    'subagents/review/skills/ai-designer-review-gate/SKILL.md',
  ];
  for (const path of reports) {
    const template = readFileSync(resolve(roleDir, path), 'utf8');
    const reportLine = template.split('\n').find(line => line.startsWith(`${field}:`)) ?? '';
    for (const category of categories) {
      expect(reportLine.toLowerCase(), `${path}: ${field}`).toContain(category);
    }
  }
});

test('every shipped declaration compiles, names registered agents and carries the declared loop and inputs', () => {
  expect(Object.keys(examples).sort()).toEqual(['critique', 'full', 'intake', 'standard']);
  for (const declaration of Object.values(examples) as any[]) {
    const graph = buildDeclaredOutcomeGraph({ declaration });
    expect(graph.plan.graphId).toBe(declaration.name);
    for (const node of declaration.nodes) {
      expect(agentIds).toContain(node.agent);
      expect(node.toolPresentation).toBeUndefined();
      expect(node.completion).toEqual({ mode: 'explicit' });
      expect(node.prompt).not.toMatch(/attempt identity|credential|graph_submit_outcome/);
      expect(node.prompt).toContain('gate-specific acceptance criteria');
      if (node.id === 'design' || node.id === 'review') {
        const worker = specialists.find(agent => agent.id === node.agent)!;
        const skillName = `ai-designer-${node.id}-gate`;
        expect(worker.config.skills).toContain(skillName);
        expect(node.prompt).toContain(`Read and apply ${skillName}`);
      }
    }
    for (const edge of declaration.edges) expect(Object.keys(edge).sort()).toEqual(['from', 'outcome', 'to']);
  }
  // Terminals are derived from the edges: only outcomes nothing routes on end a run.
  expect(buildDeclaredOutcomeGraph({ declaration: examples.standard }).plan.terminalOutcomes
    .map((entry: any) => `${entry.nodeId}/${entry.outcome}`)).toEqual(['design/escalate', 'review/escalate', 'review/pass']);
  expect(buildDeclaredOutcomeGraph({ declaration: examples.full }).plan.terminalOutcomes
    .map((entry: any) => `${entry.nodeId}/${entry.outcome}`))
    .toEqual(['context-researcher/escalate', 'design/escalate', 'review/escalate', 'review/pass']);

  expect(examples.standard.edges).toEqual([
    { from: 'design', to: 'review', outcome: 'ready' },
    { from: 'review', to: 'design', outcome: 'revise' },
  ]);
  expect(examples.full.edges).toEqual([
    { from: 'context-researcher', to: 'design', outcome: 'pass' },
    { from: 'design', to: 'review', outcome: 'ready' },
    { from: 'review', to: 'design', outcome: 'revise' },
  ]);
  for (const tier of ['standard', 'full']) {
    const declaration = examples[tier];
    expect(declaration.loop_groups).toEqual([{
      id: 'review-loop', nodes: ['design', 'review'], max_traversals: 2,
      continuation_outcome: 'revise', exit_outcome: 'pass',
    }]);
    const nodes = new Map(declaration.nodes.map((node: any) => [node.id, node]));
    expect(nodes.get('review')!.inputs ?? []).toEqual([{ from: 'design', outcome: 'ready' }]);
    const context = tier === 'full' ? [{ from: 'context-researcher', outcome: 'pass' }] : [];
    expect(nodes.get('design')!.inputs).toEqual([
      ...context, { from: 'review', outcome: 'revise', when: 'triggered' },
    ]);
    expect(nodes.get('context-researcher')?.inputs).toBeUndefined();
    expect(declaration.edges.filter((edge: any) => edge.from === 'review'))
      .toEqual([{ from: 'review', to: 'design', outcome: 'revise' }]);
  }
});

const rolePreloads = [
  ['ai-designer', ['load_role_skill', 'load_reference', 'read', 'graph_declare', 'graph_status']],
  ['ai-designer--design', ['load_role_skill', 'load_reference', 'read', 'write']],
] as const;

test('Workbench preloads live in the role declarations', () => {
  const yaml = createRequire(join(rolebox, 'package.json'))('js-yaml');
  for (const [id, expected] of rolePreloads) {
    const agent = agents.find(candidate => candidate.id === id)!;
    const directory = agent === aiDesigner ? resolve(root, 'roles/ai-designer') : specialistDir(agent);
    expect(yaml.load(readFileSync(join(directory, 'role.yaml'), 'utf8')).tool_preload).toEqual(expected);
  }
});

// Older pinned runtimes load the same graphs and ignore the Workbench hint.
test.skipIf(!existsSync(resolve(rolebox, 'src/loader/tool-preload.ts')))('the runtime resolves each role’s own Workbench preloads', () => {
  for (const [id, expected] of rolePreloads) {
    expect(agents.find(candidate => candidate.id === id)?.config.tool_preload).toEqual(expected);
  }
  for (const agent of specialists.filter(candidate => candidate.id !== 'ai-designer--design')) {
    expect(agent.config.tool_preload ?? []).not.toContain('write');
    expect(agent.config.tool_preload ?? []).not.toContain('graph_declare');
  }
});

test('the director can load its graph templates from an unrelated workspace', async () => {
  const loader = createLoadReferenceTool([aiDesigner]);
  const result = await loader.execute({ name: 'graph-examples' }, { agent: 'ai-designer', directory: tmpdir() });
  expect(result.metadata.payload.path).toBe(resolve(root, 'roles/ai-designer/references/graph-examples.json'));
  expect(JSON.parse(result.metadata.payload.content)).toEqual(examples);
});

test('the strict v3 front-end refuses legacy grammar and an unsatisfiable entry input', () => {
  const mutations: [string, (declaration: any) => void][] = [
    ['version 2', declaration => { declaration.version = 2; }],
    ['an edge carrying type/signal_filter', declaration => {
      declaration.edges[0].type = 'on_signal';
      declaration.edges[0].signal_filter = ['ready'];
    }],
    ['a node budget carrying max_retries', declaration => { declaration.nodes[0].budget.max_retries = 0; }],
  ];
  for (const [label, change] of mutations) {
    const declaration = structuredClone(examples.standard);
    change(declaration);
    expect(() => buildDeclaredOutcomeGraph({ declaration }), label).toThrow();
  }
});

test('an entry node that consumes only the loop back-edge is refused at start, never dispatched', async () => {
  const declaration = structuredClone(examples.standard);
  declaration.nodes.find((node: any) => node.id === 'design').inputs = [{ from: 'review', outcome: 'revise' }];
  // The edge from review to design makes review an upstream node, so parsing succeeds; the runtime is
  // the gate that must refuse the start instead of dispatching work against a result nobody produced.
  expect(() => buildDeclaredOutcomeGraph({ declaration })).not.toThrow();
  const rigged = await rig(declaration, { expectStart: 'refused' });
  expect(rigged.declared.start.refusals.map((refusal: any) => refusal.code)).toContain('dispatch-input-unbound');
  expect(rigged.deliveries).toHaveLength(0);
});

test('a critique with confirmed product defects finishes in read-only Review', async () => {
  const rigged = await rig(examples.critique);
  expect(rigged.deliveries).toHaveLength(1);
  expect(rigged.deliveries[0]).toMatchObject({
    nodeId: 'review', agent: 'ai-designer--review', inputs: [],
    prompt: expect.stringContaining('ai-designer-review-gate'),
  });
  expect(examples.critique.nodes[0].outcomes.map((outcome: any) => outcome.id)).toEqual(['pass', 'escalate']);
  const critique = {
    ...report('Review', 'pass'), report: 'The error banner covers the only Save button at the narrow width.',
  };
  expect((await rigged.submit(0, 'pass', critique)).decision).toBe('accepted');
  await rigged.drain();
  const status = await rigged.status();
  expect(status.phase).toBe('complete');
  expect(status.attempts[0].result.payload).toEqual({ kind: 'value', value: critique });
  expect(rigged.deliveries).toHaveLength(1);
});

test('the standard declaration dispatches design then review and completes only on an accepted pass', async () => {
  const rigged = await rig(examples.standard);
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design']);
  expect(rigged.deliveries[0].inputs).toEqual([]);

  const design = report('Design', 'ready');
  expect((await rigged.submit(0, 'ready', design)).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design', 'review']);
  // The review dispatch carries the accepted result its declaration binds it to.
  expect(rigged.deliveries[1].inputs).toHaveLength(1);
  expect(rigged.deliveries[1].inputs[0]).toMatchObject({
    from: 'design', outcome: 'ready', payload: { kind: 'value', value: design },
  });

  const revise = { ...report('Review', 'revise'), unresolved: [{ id: 'focus', severity: 'Critical' }] };
  expect((await rigged.submit(1, 'revise', revise)).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design', 'review', 'design']);
  expect(rigged.deliveries[2].inputs).toMatchObject([
    { from: 'review', outcome: 'revise', payload: { kind: 'value', value: revise } },
  ]);

  const redesign = report('Design', 'ready', 1);
  expect((await rigged.submit(2, 'ready', redesign)).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design', 'review', 'design', 'review']);
  expect(rigged.deliveries[3].inputs[0]).toMatchObject({
    from: 'design', outcome: 'ready', payload: { kind: 'value', value: redesign },
  });

  const pass = report('Review', 'pass', 1);
  expect((await rigged.submit(3, 'pass', pass)).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries).toHaveLength(4);
  expect(rigged.deliveries.map(request => request.agent)).toEqual([
    'ai-designer--design', 'ai-designer--review', 'ai-designer--design', 'ai-designer--review',
  ]);
  const status = await rigged.status();
  expect(status.phase).toBe('complete');
  expect(status.stop).toBeUndefined();
  expect(status.attempts.map((attempt: any) => attempt.accepted?.outcomeId))
    .toEqual(['ready', 'revise', 'ready', 'pass']);
  // No manufactured pass: exactly one accepted pass exists, and it is the submitted one.
  expect(status.attempts.filter((attempt: any) => attempt.accepted?.outcomeId === 'pass')).toHaveLength(1);
  expect(status.attempts.at(-1).result.payload).toEqual({ kind: 'value', value: pass });
  expect(status.budget.totals.executions).toBe(4);
  expect(status.loops).toMatchObject([{ id: 'review-loop', traversals: 1, maxTraversals: 2 }]);
});

test('an exhausted review stays stopped while its latest findings can continue under a fresh graph name', async () => {
  const rigged = await rig(examples.standard);
  const dispatched: string[] = [];
  const decisions: string[] = [];
  const openFinding = {
    id: 'wrap', severity: 'High', location: 'Toolbar at narrow width', fix_target: 'Design',
    evidence: 'The action label wraps into the title.', acceptance_check: 'Read both at 320px.',
  };
  for (let index = 0; index < 8; index++) {
    const request = rigged.deliveries[index];
    if (request === undefined) break;
    dispatched.push(request.nodeId);
    const outcome = request.nodeId === 'design' ? 'ready' : 'revise';
    const data = {
      ...report(request.nodeId, outcome, Math.floor(index / 2)),
      unresolved: outcome === 'revise' ? [openFinding] : [],
    };
    decisions.push((await rigged.submit(index, outcome, data)).decision);
    await rigged.drain();
  }
  expect(dispatched).toEqual(['design', 'review', 'design', 'review', 'design', 'review']);
  expect(dispatched.filter(node => node === 'design')).toHaveLength(3);
  expect(dispatched.filter(node => node === 'review')).toHaveLength(3);
  expect(decisions).toEqual(['accepted', 'accepted', 'accepted', 'accepted', 'accepted', 'accepted']);
  expect(rigged.deliveries).toHaveLength(6);

  const status = await rigged.status();
  expect(status.phase).toBe('stopped');
  expect(status.stop).toMatchObject({
    reason: 'loop-exhausted', loopGroupId: 'review-loop', nodeId: 'review',
    outcomeId: 'revise', traversals: 2, maxTraversals: 2,
  });
  expect(status.loops).toMatchObject([{ id: 'review-loop', traversals: 2, maxTraversals: 2 }]);
  expect(status.attempts.at(-1).accepted.outcomeId).toBe('revise');
  expect(status.attempts.filter((attempt: any) => attempt.accepted?.outcomeId === 'pass')).toHaveLength(0);
  expect(status.budget.totals.executions).toBe(6);

  const lastReview = status.attempts.at(-1).result.payload.value;
  const continuation = structuredClone(examples.standard);
  continuation.name = 'design-standard-r3';
  for (const node of continuation.nodes) {
    node.prompt += '\nKeep the complete toolbar readable at 320px. Try a two-row layout and recheck the whole toolbar.\n'
      + JSON.stringify(lastReview);
  }
  expect((await rigged.drain(continuation)).start.kind).toBe('started');
  const resumedDesign = rigged.deliveries.length - 1;
  expect(rigged.deliveries[resumedDesign]).toMatchObject({
    nodeId: 'design', graphId: continuation.name, prompt: expect.stringContaining(openFinding.acceptance_check),
  });
  await rigged.submit(resumedDesign, 'ready', report('Design', 'ready', 3));
  await rigged.drain(continuation);
  await rigged.submit(resumedDesign + 1, 'pass', {
    ...report('Review', 'pass', 3), evidence: 'Read the entire toolbar at 320px; the action and title fit on separate rows.',
  });
  await rigged.drain(continuation);
  expect((await rigged.status(continuation.name)).phase).toBe('complete');
  expect((await rigged.status()).phase).toBe('stopped');
});

test('full design receives all findings, including retained and new minor defects after the main fix', async () => {
  const rigged = await rig(examples.full);
  const context = { ...report('Context', 'pass'), audience: 'Collection owner' };
  await rigged.submit(0, 'pass', context);
  await rigged.drain();
  expect(rigged.deliveries[1].inputs).toMatchObject([
    { from: 'context-researcher', outcome: 'pass', payload: { kind: 'value', value: context } },
  ]);
  const [originalContext] = rigged.deliveries[1].inputs;
  const rename = {
    id: 'rename', severity: 'High', location: 'Saved view row menu', fix_target: 'Design',
    evidence: 'The item menu only opens a preview.',
    acceptance_check: 'Rename the selected item from its row and reopen it under its new name.',
  };
  const rowSpacing = {
    id: 'row-spacing', severity: 'Low', location: 'Saved view details', fix_target: 'Design',
    evidence: 'The owner row is inset four pixels farther than the other details.',
    acceptance_check: 'Compare the left edges of all detail rows on the narrow layout.',
  };
  const dialogSpacing = {
    id: 'dialog-spacing', severity: 'Low', location: 'Rename dialog', fix_target: 'Design',
    evidence: 'The new dialog repeats the extra inset on its name field label.',
    acceptance_check: 'Compare the left edges of the name field and its label.',
  };
  const rounds = [[rename, rowSpacing], [rowSpacing, dialogSpacing]];
  for (const [round, findings] of rounds.entries()) {
    const designAttempt = rigged.deliveries.length - 1;
    await rigged.submit(designAttempt, 'ready', report('Design', 'ready', round));
    await rigged.drain();
    const reviewAttempt = rigged.deliveries.length - 1;
    const feedback = {
      ...report('Review', 'revise', round), reason: findings.map(finding => finding.evidence).join(' '), unresolved: findings,
    };
    expect((await rigged.submit(reviewAttempt, 'revise', feedback)).decision).toBe('accepted');
    await rigged.drain();
    const repair = rigged.deliveries.at(-1);
    expect(repair.nodeId).toBe('design');
    expect(repair.inputs).toHaveLength(2);
    const [contextInput, reviewInput] = repair.inputs;
    expect(contextInput).toEqual(originalContext);
    expect(reviewInput.attemptId).toBe(rigged.deliveries[reviewAttempt].attemptId);
    expect(reviewInput.payload).toEqual({ kind: 'value', value: feedback });
  }

  const lastDesign = rigged.deliveries.length - 1;
  await rigged.submit(lastDesign, 'ready', report('Design', 'ready', 2));
  await rigged.drain();
  const lastReview = rigged.deliveries.length - 1;
  expect(rigged.deliveries[lastReview].inputs[0].attemptId).toBe(rigged.deliveries[lastDesign].attemptId);
  const pass = {
    ...report('Review', 'pass', 2),
    evidence: 'Renamed and reopened the view. At both widths the detail rows align, and the dialog label lines up with its field.',
  };
  expect((await rigged.submit(lastReview, 'pass', pass)).decision).toBe('accepted');
  await rigged.drain();
  const status = await rigged.status();
  expect(status.attempts.map((attempt: any) => attempt.accepted?.outcomeId))
    .toEqual(['pass', 'ready', 'revise', 'ready', 'revise', 'ready', 'pass']);
  expect(status.phase).toBe('complete');
});

test('a context escalation never starts artifact work', async () => {
  const rigged = await rig(examples.full);
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['context-researcher']);
  const escalation = {
    schema_version: 1, gate: 'Context', status: 'needs-user-input',
    reason: 'Audience conflict', unresolved: [],
  };
  expect((await rigged.submit(0, 'escalate', escalation)).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['context-researcher']);
  const status = await rigged.status();
  expect(status.attempts.map((attempt: any) => attempt.accepted?.outcomeId)).toEqual(['escalate']);
  expect(status.budget.totals.executions).toBe(1);
  expect(status.nodes.map((node: any) => node.node_id)).toEqual(['context-researcher', 'design', 'review']);
  expect(status.nodes.find((node: any) => node.node_id === 'design').status).toBe('pending');
});

test('a bound worker settles only its own node and a refused submission never advances a consumer', async () => {
  const rigged = await rig(examples.standard);
  const designSession = `worker:${rigged.deliveries[0].attemptId}`;
  for (const tool of ['graph_declare', 'graph_control', 'graph_status', 'graph_audit']) {
    expect((await rigged.call(tool, {}, designSession)).code).toBe('worker-tool-forbidden');
  }
  expect((await rigged.submit(0, 'ready', report('Design', 'ready'))).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design', 'review']);

  // The design attempt's credential is bound to design and cannot be re-aimed at review.
  const foreign = await rigged.call('graph_submit_outcome', {
    graph_id: examples.standard.name, node_id: 'review', outcome_id: 'revise',
    credential: rigged.deliveries[0].credential, data: report('Review', 'revise'),
  }, designSession);
  expect(foreign.decision).not.toBe('accepted');
  expect(foreign.refusals.map((refusal: any) => refusal.code)).toContain('credential-node-mismatch');

  // review declares pass | revise | escalate, so 'ready' cannot settle it.
  const undeclared = await rigged.submit(1, 'ready', report('Review', 'ready'));
  expect(undeclared.decision).not.toBe('accepted');
  expect(undeclared.refusals.map((refusal: any) => refusal.code)).toContain('undeclared-outcome');

  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design', 'review']);
  const blocked = await rigged.status();
  expect(blocked.attempts.map((attempt: any) => attempt.accepted?.outcomeId)).toEqual(['ready', undefined]);

  // Its own attempt with its own credential still settles the node and releases the consumer.
  expect((await rigged.submit(1, 'revise', report('Review', 'revise'))).decision).toBe('accepted');
  await rigged.drain();
  expect(rigged.deliveries.map(request => request.nodeId)).toEqual(['design', 'review', 'design']);
});
