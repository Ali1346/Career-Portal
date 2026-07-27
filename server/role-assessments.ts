import { createHash } from 'node:crypto'

type RawQuestion = [prompt: string, correctIndex: number, options: [string, string, string, string]]

export type RoleAssessmentSeed = {
  id: string
  jobId: string
  title: string
  description: string
  durationMinutes: number
  passingScore: number
  questions: Array<{
    id: string
    prompt: string
    options: [string, string, string, string]
    correctIndex: number
  }>
}

const q = (
  prompt: string,
  correctIndex: number,
  optionA: string,
  optionB: string,
  optionC: string,
  optionD: string,
): RawQuestion => [prompt, correctIndex, [optionA, optionB, optionC, optionD]]

const commonQuestions: RawQuestion[] = [
  q('Instructions for a task are unclear. What should you do first?', 2,
    'Guess and submit quickly', 'Copy an unrelated previous task', 'Ask a focused question and confirm the expected result', 'Wait without telling anyone'),
  q('Which password is strongest for a work account?', 2,
    'career123', 'Password2026', 'Blue!River7-Lamp$Cloud', 'mynameandbirthday'),
  q('A deadline may be missed. What is the most professional response?', 1,
    'Stay silent until the deadline passes', 'Report the risk early, explain the cause, and propose a recovery plan', 'Mark the task complete anyway', 'Blame another person'),
  q('What does confidentiality mean in remote work?', 1,
    'Share files with friends for advice', 'Use private information only for authorized work and protect access', 'Post project details in a public group', 'Keep all mistakes secret from a supervisor'),
  q('Which update gives a manager the clearest picture of progress?', 3,
    'Working on it', 'Almost done', 'No problems', 'Completed items, remaining work, blockers, and next deadline'),
]

const roleSpecific: Record<string, RawQuestion[]> = {
  'job-online-teaching': [
    q('What is the best way to confirm that a learner understood a new concept?', 1, 'Ask whether everything is clear', 'Ask the learner to explain or apply it in their own words', 'Repeat the same sentence louder', 'Move to the next topic immediately'),
    q('A learner gives an incorrect answer. What should the teacher do?', 2, 'Embarrass the learner so they remember', 'Ignore the answer', 'Acknowledge the effort, identify the misconception, and guide another attempt', 'Give the correct answer without explanation'),
    q('A strong online lesson objective should be:', 0, 'Specific and measurable', 'As broad as possible', 'Hidden from the learner', 'Based only on lesson duration'),
    q('A learner is repeatedly distracted during class. What is the best first response?', 3, 'End the class immediately', 'Increase homework as punishment', 'Contact other learners', 'Re-engage them with a focused question and reset expectations respectfully'),
    q('The teaching platform disconnects during a lesson. What should happen first?', 1, 'Mark the learner absent', 'Use the agreed backup channel and communicate the recovery plan', 'Wait silently for the learner', 'Delete the lesson record'),
    q('Which assessment is most useful during a lesson?', 2, 'Only a final exam', 'A question unrelated to the objective', 'Short checks that reveal understanding before moving on', 'Grading based on attendance alone'),
    q('How should a teacher handle a learner who needs more time?', 0, 'Adjust pacing and provide another clear example', 'Skip the learner', 'Lower every learning objective', 'Ask another learner to teach the class'),
    q('A learner submits copied work. What is the appropriate response?', 3, 'Publish the learner’s name', 'Give full credit', 'Ignore it once', 'Follow the integrity policy, discuss originality, and require corrected work'),
    q('Effective feedback is:', 1, 'Personal and judgmental', 'Specific, timely, and connected to an improvement action', 'Only a numerical score', 'Given only when work is perfect'),
    q('Before sharing a screen, a teacher should:', 2, 'Close the learning platform', 'Disable all audio', 'Hide unrelated private tabs, messages, and files', 'Share the entire desktop without checking'),
    q('Which approach best supports different learning needs?', 0, 'Use examples, explanation, practice, and checks in more than one format', 'Teach every learner at exactly the same pace', 'Avoid learner questions', 'Use only long lectures'),
    q('A lesson is running behind schedule. What is the best action?', 2, 'Rush through every remaining topic', 'Extend without asking', 'Prioritize the objective, summarize lower-priority material, and plan follow-up', 'End without a recap'),
    q('What should a useful lesson record contain?', 1, 'Only the date', 'Objective covered, learner progress, difficulties, and next step', 'Private opinions about the learner', 'Other learners’ results'),
    q('When a safeguarding concern appears, the teacher should:', 3, 'Investigate publicly', 'Promise total secrecy', 'Contact the learner outside approved channels', 'Follow the organization’s safeguarding and escalation procedure promptly'),
    q('What is the best way to close an online lesson?', 0, 'Recap the objective, check understanding, and confirm next work', 'Introduce a completely new topic', 'End as soon as time expires', 'Ask only whether the learner enjoyed it'),
  ],
  'job-data-entry': [
    q('A value in the source document differs from the existing database. What should you do?', 1, 'Choose the value that looks better', 'Verify the source and follow the discrepancy procedure', 'Average both values', 'Delete the record'),
    q('What is the main purpose of a validation rule?', 2, 'Make typing slower', 'Change correct values', 'Prevent or flag data that does not match the required format', 'Hide duplicate rows'),
    q('You find two records that may be duplicates. What is the safest action?', 3, 'Delete both immediately', 'Keep both without a note', 'Merge them using guesses', 'Compare unique identifiers and follow the duplicate-handling process'),
    q('A project requires dates as YYYY-MM-DD. Which entry is correct?', 0, '2026-07-26', '26/07/26', 'July 26', '07-26-2026'),
    q('A spreadsheet total appears wrong. What should you check first?', 1, 'The font color', 'Source values and the formula range', 'The worksheet name', 'The printer settings'),
    q('How should confidential source files be handled?', 2, 'Upload them to a personal drive', 'Send them through public chat', 'Use only approved storage and access controls', 'Keep copies on any available device'),
    q('Which quality-control method is strongest?', 0, 'Recheck critical fields and sample completed records against the source', 'Trust every entry without review', 'Review only easy rows', 'Change values that look unusual'),
    q('A scanned number is unreadable. What should you enter?', 3, 'A likely number', 'Zero', 'The previous row’s value', 'Flag it for clarification according to the missing-data rule'),
    q('Why is consistent file versioning important?', 1, 'It makes filenames longer', 'It prevents work on outdated copies and preserves a clear history', 'It removes the need for backups', 'It allows anyone to overwrite records'),
    q('Sorting a spreadsheet changes what?', 2, 'The underlying values', 'The formulas permanently', 'The display order of rows when done correctly', 'The number of records'),
    q('A required field is blank in the source. What should you do?', 0, 'Use the approved missing-value code or escalate it', 'Invent a value', 'Copy from another person', 'Remove the row without permission'),
    q('A CSV contains product codes with leading zeros. How should the column be treated?', 3, 'As currency', 'As dates', 'As percentages', 'As text so the zeros are preserved'),
    q('What creates a useful audit trail?', 2, 'Deleting earlier versions', 'Using anonymous shared accounts', 'Recording who changed what and when', 'Keeping changes only in memory'),
    q('Keyboard shortcuts should be used when they:', 1, 'Replace all verification', 'Improve speed without reducing accuracy', 'Allow fields to be skipped', 'Change project rules'),
    q('Before final submission, you should:', 0, 'Confirm record count, required fields, format, and quality checks', 'Rename columns without approval', 'Remove flagged rows', 'Convert all numbers to text'),
  ],
  'job-call-chat-agent': [
    q('What makes a strong opening for a customer conversation?', 1, 'Ask for payment immediately', 'Greet the customer, identify yourself, and ask how you can help', 'Use an informal nickname', 'Wait for the customer to repeat the issue'),
    q('A customer is angry. What should the agent do first?', 2, 'Argue with the customer', 'End the conversation', 'Acknowledge the concern and gather the facts calmly', 'Promise compensation without authority'),
    q('Before discussing private account information, the agent should:', 0, 'Complete the approved identity-verification steps', 'Ask for a social-media profile', 'Read all account details aloud', 'Skip verification if the customer sounds confident'),
    q('When placing a caller on hold, the agent should:', 3, 'Mute without warning', 'Leave indefinitely', 'Transfer immediately', 'Explain why, ask permission, and return with updates'),
    q('When should an issue be escalated?', 1, 'Whenever the queue is busy', 'When it exceeds the agent’s authority, risk level, or documented troubleshooting scope', 'Before asking any questions', 'Only after the customer disconnects'),
    q('How should an agent manage multiple live chats?', 2, 'Send identical answers to everyone', 'Ignore older chats', 'Track each context carefully and set honest response expectations', 'Close chats without resolution'),
    q('Which written tone is most professional?', 0, 'Clear, respectful, concise, and free of blame', 'Sarcastic and informal', 'All capital letters', 'Technical language the customer cannot understand'),
    q('You do not know an answer. What should you say?', 3, 'Make a reasonable guess', 'Tell the customer to search online', 'Say the issue is impossible', 'Explain that you will verify the information or escalate it'),
    q('A customer posts sensitive information in chat. What should you do?', 1, 'Copy it to personal notes', 'Follow the privacy procedure and ask them not to share unnecessary sensitive data', 'Forward it to another customer', 'Publish it in the team channel'),
    q('A useful case note should include:', 2, 'Personal opinions', 'Only the customer’s name', 'Issue, verification, actions taken, outcome, and next step', 'Unrelated conversation details'),
    q('Before closing a resolved case, the agent should:', 0, 'Confirm the solution works and explain any next steps', 'Delete the conversation', 'Ask for another issue', 'Promise the issue can never recur'),
    q('A customer has difficulty understanding instructions. What is best?', 3, 'Repeat faster', 'Use more jargon', 'End the chat', 'Use short steps, plain language, and ask them to confirm each stage'),
    q('During a known service outage, the agent should:', 1, 'Hide the outage', 'Use the approved status message and avoid unsupported promises', 'Blame the technical team', 'Tell every customer a different recovery time'),
    q('What is a professional closing?', 2, 'Done.', 'Do not contact us again.', 'Summarize the resolution, confirm further help is not needed, and thank the customer', 'Close without notice'),
    q('A customer becomes abusive. The agent should:', 0, 'Set respectful boundaries and follow the abuse/escalation policy', 'Respond with the same language', 'Share the transcript publicly', 'Reveal personal information'),
  ],
  'job-translator': [
    q('What is the translator’s primary goal?', 2, 'Replace every word literally', 'Shorten every document', 'Preserve meaning, tone, and purpose accurately', 'Add personal explanations'),
    q('A source sentence is ambiguous. What should you do?', 1, 'Choose the most dramatic meaning', 'Check context and ask the client when ambiguity affects accuracy', 'Delete the sentence', 'Translate both meanings without a note'),
    q('Why use an approved glossary?', 0, 'To keep terminology consistent', 'To avoid reading context', 'To change the author’s style', 'To remove quality review'),
    q('Confidential translation files should be:', 3, 'Shared with friends for review', 'Uploaded to a public translator', 'Stored indefinitely on personal devices', 'Handled only through approved systems and recipients'),
    q('How should proper names be translated?', 1, 'Always translate their meaning', 'Follow the client’s transliteration or official-name guidance', 'Replace them with local names', 'Omit them'),
    q('An idiom has no direct equivalent. What is best?', 2, 'Translate every word literally', 'Remove it', 'Use a target-language expression that preserves the intended meaning and tone', 'Add an unrelated proverb'),
    q('Numbers, units, and dates should be:', 0, 'Verified and formatted according to the target requirements', 'Rounded without permission', 'Left unchecked', 'Converted using estimates'),
    q('What is the best review sequence?', 3, 'Check spelling only', 'Compare only paragraph count', 'Read the target without the source', 'Compare source to target, then review target fluency and formatting'),
    q('You encounter an unfamiliar technical term. What should you do?', 1, 'Guess from its spelling', 'Research authoritative sources and follow the project glossary', 'Skip it', 'Use a casual synonym'),
    q('Why preserve document formatting?', 2, 'It makes translation slower', 'It changes the meaning', 'It helps the target document match structure and usability requirements', 'It eliminates proofreading'),
    q('Machine translation output should be:', 0, 'Used only as permitted and fully reviewed for accuracy and confidentiality', 'Submitted without reading', 'Assumed confidential on every public website', 'Used to replace the glossary'),
    q('How should formal source text usually be rendered?', 3, 'As slang', 'As humor', 'As shorter informal notes', 'With an equivalent formal register in the target language'),
    q('What is the best way to detect omissions?', 1, 'Count only pages', 'Compare each source segment with its target segment', 'Check the filename', 'Run spellcheck only'),
    q('A client instruction conflicts with the source context. What should you do?', 2, 'Ignore the instruction silently', 'Rewrite the source', 'Raise a focused query before finalizing', 'Choose at random'),
    q('Final translation QA should confirm:', 0, 'Accuracy, completeness, terminology, language quality, and formatting', 'Only word count', 'Only delivery time', 'Only punctuation'),
  ],
  'job-account-handling': [
    q('How should business-account credentials be stored?', 2, 'In a shared spreadsheet', 'In personal messages', 'In an approved password manager with controlled access', 'In the account biography'),
    q('What does multi-factor authentication provide?', 1, 'A public backup password', 'An additional verification layer beyond the password', 'Automatic content approval', 'Unlimited account access'),
    q('A team member needs account access for one task. What is best?', 3, 'Share the owner password', 'Make them permanent owner', 'Disable login alerts', 'Grant the minimum role and remove it when no longer needed'),
    q('Before scheduling public content, you should:', 0, 'Confirm approved text, media, account, date, and time zone', 'Publish a draft to test it', 'Change the message', 'Use a personal account'),
    q('A suspicious login alert appears. What should happen first?', 2, 'Ignore it if no content changed', 'Delete the alert', 'Secure access, review sessions, and follow the incident procedure', 'Post about the alert publicly'),
    q('Who should approve sensitive public content?', 1, 'Any available user', 'The designated account owner or authorized reviewer', 'The platform automatically', 'A customer in comments'),
    q('A useful account audit log records:', 3, 'Only follower count', 'Personal opinions', 'Deleted passwords', 'Access, content changes, approvals, and security events'),
    q('If an account is locked, the recovery process should use:', 0, 'Official recovery channels and verified ownership information', 'A stranger offering access', 'Repeated random passwords', 'A new fake identity'),
    q('Why must platform policies be followed?', 2, 'They guarantee popularity', 'They replace company rules', 'Violations can create security, legal, or account-suspension risk', 'They allow unapproved automation'),
    q('Client and personal account data should be:', 1, 'Mixed for convenience', 'Kept separated through approved profiles, permissions, and storage', 'Shared in public folders', 'Copied to every device'),
    q('A sudden drop in performance metrics should be handled by:', 3, 'Buying fake engagement', 'Deleting previous reports', 'Changing data labels', 'Checking data accuracy, timing, content, and platform changes before concluding'),
    q('Before changing billing details on an account, you need:', 0, 'Explicit authorization and a verified secure process', 'Only the card number', 'A screenshot from social media', 'No approval if the amount is small'),
    q('When a contractor leaves, account access should be:', 2, 'Kept for future work', 'Shared with a replacement', 'Revoked promptly and reviewed across connected tools', 'Ignored until password expiry'),
    q('How should a public complaint be answered?', 1, 'Reveal the customer record', 'Acknowledge it professionally and move private details to an approved private channel', 'Delete every complaint', 'Argue publicly'),
    q('What should an account-recovery backup include?', 3, 'Public passwords', 'Personal security questions', 'Unapproved phone numbers', 'Current authorized contacts, recovery codes, and documented ownership controls'),
  ],
  'job-assignment-writing': [
    q('What is the foundation of acceptable assignment support?', 1, 'Copying a previous submission', 'Original work that follows the brief and applicable integrity rules', 'Changing only the title', 'Using claims without evidence'),
    q('When should a source be cited?', 2, 'Only when it is a website', 'Only for direct quotations', 'When ideas, facts, data, or wording come from that source', 'Only in the final paragraph'),
    q('Before writing, the best first step is to:', 0, 'Analyze the question, requirements, audience, and marking criteria', 'Write the conclusion', 'Choose random sources', 'Format the cover page only'),
    q('What makes an effective outline?', 3, 'A list of unrelated facts', 'Only the word count', 'A copied table of contents', 'A logical sequence of claims, evidence, and sections answering the task'),
    q('Plagiarism includes:', 1, 'Using common knowledge', 'Presenting another person’s words or ideas without proper acknowledgment', 'Proofreading your own work', 'Using an approved citation style'),
    q('Which source is generally strongest for an academic claim?', 2, 'An anonymous comment', 'An advertisement', 'A relevant peer-reviewed or authoritative publication', 'An unsourced social post'),
    q('You may miss the deadline. What should you do?', 0, 'Communicate early with an honest progress and recovery plan', 'Submit copied material', 'Stop responding', 'Change the deadline yourself'),
    q('Client feedback conflicts with the assignment instructions. What is best?', 3, 'Follow both silently', 'Ignore the instructions', 'Remove the section', 'Clarify the conflict before revising'),
    q('Good paraphrasing means:', 1, 'Changing two words', 'Expressing the source meaning genuinely in new structure and wording, with citation', 'Removing the author name', 'Translating and claiming ownership'),
    q('Grammar review should happen:', 2, 'Instead of checking argument quality', 'Only through automatic software', 'After content revision, with a final human proofread', 'Only if the client asks'),
    q('A statistical claim should be supported by:', 0, 'A traceable, relevant source and correct interpretation', 'A guess', 'A decorative chart', 'A general opinion'),
    q('Why follow the required citation style consistently?', 3, 'To increase word count', 'To hide weak sources', 'To replace references', 'To make attribution clear and meet submission requirements'),
    q('If the brief specifies a 2,000-word analytical report, you should:', 1, 'Submit slides instead', 'Plan analysis and evidence within the requested format and range', 'Write only a summary', 'Ignore the word limit'),
    q('Responsible academic assistance should:', 2, 'Complete prohibited impersonation', 'Guarantee grades', 'Support learning and comply with institutional and client integrity requirements', 'Fabricate research data'),
    q('Final review should verify:', 0, 'The brief, structure, evidence, originality, citations, language, and formatting', 'Only page count', 'Only the introduction', 'Only file size'),
  ],
  'job-virtual-assistant': [
    q('Two important meetings overlap. What should a virtual assistant do?', 2, 'Delete one meeting', 'Accept both silently', 'Check priorities and constraints, then propose clear alternatives', 'Move both without asking'),
    q('How should incoming tasks be prioritized?', 1, 'By the sender’s title only', 'By urgency, impact, deadline, and dependencies', 'By shortest description', 'In alphabetical order'),
    q('A meeting includes people in several time zones. What is essential?', 3, 'Use the assistant’s local time only', 'Send no time zone', 'Assume everyone converts it', 'Confirm the time zone and provide an unambiguous calendar invitation'),
    q('Which email reply is most useful?', 0, 'A concise response that answers the request and confirms the next action', 'Received.', 'A long unrelated explanation', 'No response until all work is finished'),
    q('Confidential documents should be shared:', 2, 'Through a public link', 'From a personal email', 'With approved recipients using the required access settings', 'Without checking permissions'),
    q('A task tracker should show:', 1, 'Only completed work', 'Owner, status, deadline, priority, and relevant notes', 'Private passwords', 'Unconfirmed rumors'),
    q('Before booking travel, verify:', 3, 'Only ticket color', 'Social media reviews only', 'The cheapest option only', 'Names, dates, destination, policy, budget, and traveler approval'),
    q('Useful meeting minutes capture:', 0, 'Decisions, action owners, deadlines, and key context', 'Every spoken word', 'Personal opinions', 'Only attendance'),
    q('A recurring task keeps being missed. What is best?', 2, 'Wait for another failure', 'Remove the task', 'Create a reliable reminder/checklist and confirm ownership', 'Mark it complete in advance'),
    q('A vendor invoice differs from the approved amount. What should you do?', 1, 'Pay it quickly', 'Verify the agreement and escalate the discrepancy before payment', 'Edit the invoice', 'Ignore the difference'),
    q('A request from the manager is ambiguous. What should you do?', 3, 'Pick the largest scope', 'Ask another client', 'Delay without notice', 'Confirm the desired outcome, deadline, and constraints'),
    q('Which filename is clearest?', 0, 'ProjectAlpha_StatusReport_2026-07-26_v2.docx', 'document-final-new.docx', 'file1.docx', 'untitled.docx'),
    q('A deliverable may be late because a dependency is missing. What is best?', 2, 'Hide the dependency', 'Submit incomplete work as final', 'Flag the dependency early and propose a revised path or deadline', 'Delete the task'),
    q('Automation should be used when:', 1, 'Nobody understands it', 'The process is approved, repeatable, monitored, and has an exception path', 'It sends private data publicly', 'It removes all review'),
    q('At handoff, the next person needs:', 3, 'Only a greeting', 'Old unrelated files', 'The assistant’s password', 'Current status, files, decisions, open risks, owners, and next actions'),
  ],
  'job-cyber-security': [
    q('An email asks you to urgently open an unexpected attachment. What is safest?', 1, 'Open it on a personal device', 'Verify the sender through a separate channel and report suspected phishing', 'Forward it to coworkers', 'Disable antivirus first'),
    q('What is the principle of least privilege?', 2, 'Everyone receives admin access', 'Access never expires', 'Users receive only the access needed for their authorized tasks', 'Passwords are shared within teams'),
    q('Why should security patches be applied promptly?', 0, 'They often fix known vulnerabilities attackers can exploit', 'They guarantee no future incidents', 'They replace backups', 'They make all passwords stronger'),
    q('Which log event deserves investigation?', 3, 'A normal scheduled backup', 'A documented admin login', 'A successful health check', 'Repeated failed logins followed by an unusual successful login'),
    q('A workstation may be compromised. What is the first priority?', 1, 'Post about it publicly', 'Follow the incident plan to contain it and notify the security contact', 'Delete all logs', 'Continue normal use'),
    q('Strong account protection combines:', 2, 'A reused password and security question', 'A short password changed daily', 'A unique strong password, MFA, and secure recovery controls', 'A shared team password'),
    q('Data classification helps an organization:', 0, 'Apply handling controls based on sensitivity and requirements', 'Make all data public', 'Avoid access reviews', 'Remove legal obligations'),
    q('A backup is reliable only when:', 3, 'It exists on the same device', 'It has never been checked', 'It is publicly accessible', 'Restore procedures are tested and recovery requirements are met'),
    q('You discover a vulnerability in an authorized test. What should you do?', 1, 'Exploit unrelated systems', 'Document and report it through the approved disclosure process', 'Publish it immediately', 'Sell the details'),
    q('When using public Wi-Fi for work, you should:', 2, 'Disable device security', 'Share files locally', 'Use approved secure connectivity and avoid unprotected sensitive activity', 'Accept every certificate warning'),
    q('Endpoint protection reports malware. What should happen?', 0, 'Follow containment and incident-response instructions without tampering with evidence', 'Delete the alert only', 'Send the file to friends', 'Turn protection off'),
    q('A firewall rule should be:', 3, 'Open to every source by default', 'Permanent without review', 'Based on convenience only', 'Limited to required traffic, documented, tested, and reviewed'),
    q('Encryption protects data by:', 1, 'Removing the need for authorization', 'Making it unreadable without the appropriate key', 'Guaranteeing data accuracy', 'Making backups unnecessary'),
    q('Why preserve incident evidence?', 2, 'To increase storage use', 'To identify employees publicly', 'To support accurate investigation, recovery, and reporting', 'To avoid documenting actions'),
    q('A caller requests a password reset and claims to be an executive. What should you do?', 0, 'Follow the same identity verification and authorization process', 'Skip verification due to seniority', 'Send a temporary password in public chat', 'Ask for their old password'),
  ],
  'job-project-management': [
    q('What is project scope?', 1, 'The team contact list', 'The defined outcomes, deliverables, boundaries, and requirements', 'Only the budget', 'Only the deadline'),
    q('The critical path identifies:', 2, 'The cheapest tasks', 'Optional work', 'The dependent task sequence that determines earliest completion', 'The largest team'),
    q('A risk register should include:', 0, 'Risk, likelihood, impact, owner, response, and status', 'Only resolved issues', 'Employee passwords', 'Unapproved scope'),
    q('A stakeholder asks for a major new feature. What should happen?', 3, 'Add it silently', 'Reject every change', 'Remove another feature without review', 'Assess impact and use the agreed change-control process'),
    q('A task is blocked by another team. What is best?', 1, 'Hide the blocker', 'Record it, contact the owner, assess impact, and escalate when needed', 'Mark it complete', 'Create a duplicate project'),
    q('A useful status report focuses on:', 2, 'Activity without outcomes', 'Only positive news', 'Progress against plan, milestones, risks, decisions, and next steps', 'Private opinions'),
    q('Dependencies should be managed by:', 0, 'Identifying owners, dates, conditions, and impact before they become blockers', 'Ignoring external tasks', 'Scheduling all work simultaneously', 'Removing milestones'),
    q('Good estimates should be based on:', 3, 'Optimism only', 'The requested deadline only', 'The longest possible duration', 'Scope, assumptions, effort, capacity, dependencies, and uncertainty'),
    q('Quality acceptance criteria should be:', 1, 'Defined after delivery', 'Clear and agreed before work is judged complete', 'Kept only by the manager', 'Different for every reviewer'),
    q('Two team members disagree on approach. The project manager should:', 2, 'Choose a favorite person', 'Ignore the conflict', 'Clarify objectives and evidence, facilitate a decision, and document it', 'Remove both people'),
    q('In an agile backlog, higher-priority items should be:', 0, 'Clear enough for the team to understand value and acceptance conditions', 'Always the largest tasks', 'Unrelated to objectives', 'Changed during work without discussion'),
    q('A milestone represents:', 3, 'Every email sent', 'A daily meeting', 'A personal reminder', 'A significant checkpoint or completed outcome'),
    q('Actual spending exceeds the planned budget. What should happen?', 1, 'Hide the variance', 'Analyze cause and forecast, then communicate options and impact', 'Delete expense records', 'Increase budget without approval'),
    q('A retrospective is used to:', 2, 'Assign public blame', 'Rewrite completed scope', 'Identify what worked, what did not, and concrete improvements', 'Approve invoices'),
    q('Project closure should include:', 0, 'Acceptance, handover, open-item ownership, records, and lessons learned', 'Deleting all documentation', 'Leaving vendor accounts active', 'Starting new work without approval'),
  ],
  'job-software-development': [
    q('Before implementing a feature, a developer should first:', 1, 'Choose a framework at random', 'Clarify requirements, acceptance criteria, and constraints', 'Write deployment scripts only', 'Copy unrelated code'),
    q('What is the safest version-control practice?', 2, 'Commit secrets', 'Work directly on production', 'Use focused changes, meaningful commits, review, and protected branches', 'Share one account'),
    q('A good automated test should:', 0, 'Verify an expected behavior and fail clearly when it breaks', 'Depend on random external state', 'Always pass', 'Replace all human review'),
    q('The purpose of code review is to:', 3, 'Judge the author personally', 'Delay every release', 'Change formatting only', 'Find defects, improve maintainability, and share understanding'),
    q('API keys should be stored:', 1, 'Inside client-side JavaScript', 'In approved secret storage or environment configuration', 'In source-control comments', 'In public documentation'),
    q('Good error handling should:', 2, 'Hide every failure', 'Expose internal secrets', 'Handle expected failures safely and log useful non-sensitive context', 'Retry forever'),
    q('How should user values be included in SQL?', 0, 'Through parameterized queries', 'By string concatenation', 'By disabling database permissions', 'By trusting browser validation'),
    q('Before adding a dependency, check:', 3, 'Only download count', 'Whether its logo matches', 'Whether it avoids tests', 'Maintenance, security, license, size, and actual need'),
    q('Accessible frontend controls should have:', 1, 'Color alone as a label', 'Semantic structure, keyboard support, and an accessible name', 'Tiny click targets', 'Mouse-only behavior'),
    q('A performance change should be evaluated using:', 2, 'Personal preference', 'File name length', 'Measurements before and after under representative conditions', 'Only local build time'),
    q('Application logs should avoid:', 0, 'Passwords, tokens, and unnecessary personal data', 'Timestamps', 'Request IDs', 'Error categories'),
    q('A safe production deployment includes:', 3, 'No health checks', 'Manual edits only', 'Deleting the previous release', 'A verified build, health checks, monitoring, and rollback plan'),
    q('Server-side API validation is necessary because:', 1, 'Browsers cannot send JSON', 'Clients can be bypassed or send malformed and unauthorized data', 'It replaces authentication', 'It improves colors'),
    q('A race condition occurs when:', 2, 'Code uses a loop', 'A page has multiple buttons', 'Timing between concurrent operations changes the outcome incorrectly', 'A database has an index'),
    q('Useful technical documentation explains:', 0, 'Purpose, setup, interfaces, important decisions, and operational procedures', 'Only the project name', 'Private credentials', 'Every temporary debugging step'),
  ],
}

function stableQuestionId(jobId: string, position: number) {
  const hex = createHash('sha256').update(`${jobId}:${position}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

const roles: Array<[jobId: string, role: string, summary: string]> = [
  ['job-online-teaching', 'Online Teaching', 'teaching judgment, learner support, lesson delivery, and online classroom safety'],
  ['job-data-entry', 'Data Entry', 'data accuracy, validation, spreadsheet handling, privacy, and quality control'],
  ['job-call-chat-agent', 'Call and Chat Agent', 'customer communication, verification, case handling, escalation, and service recovery'],
  ['job-translator', 'Translator', 'meaning, terminology, confidentiality, cultural accuracy, review, and translation quality'],
  ['job-account-handling', 'Account Handling', 'secure access, content approval, platform operations, recovery, and account governance'],
  ['job-assignment-writing', 'Assignment Writing', 'brief analysis, research, originality, citations, academic integrity, and final quality'],
  ['job-virtual-assistant', 'Virtual Assistant', 'scheduling, prioritization, communication, documentation, confidentiality, and handover'],
  ['job-cyber-security', 'Cyber Security', 'security awareness, access control, incident response, vulnerability handling, and data protection'],
  ['job-project-management', 'Project Management', 'scope, scheduling, risks, stakeholders, delivery controls, and project closure'],
  ['job-software-development', 'Software Development', 'requirements, secure coding, testing, review, deployment, and maintainability'],
]

export const roleAssessments: RoleAssessmentSeed[] = roles.map(([jobId, role, summary]) => {
  // Lead with role-specific scenarios so candidates immediately receive the test for their applied job.
  const questions = [...roleSpecific[jobId], ...commonQuestions]
  return {
    id: `assessment-${jobId}`,
    jobId,
    title: `${role} Skills Assessment`,
    description: `A practical assessment of ${summary}.`,
    durationMinutes: 25,
    passingScore: 70,
    questions: questions.map(([prompt, correctIndex, options], index) => ({
      id: stableQuestionId(jobId, index + 1),
      prompt,
      options,
      correctIndex,
    })),
  }
})
