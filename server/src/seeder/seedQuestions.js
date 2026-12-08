import dotenv from "dotenv";
import mongoose from "mongoose";

import connectDB from "../config/db.js";
import Question from "../models/Question.js";
import Quiz from "../models/Quiz.js";

dotenv.config();

// ================= QUESTIONS =================

const questions = [
  {
    type: "mcq",
    prompt: "What is the primary purpose of an Integrated Management System (IMS)?",
    options: [
      "To maintain separate management systems without coordination",
      "To combine relevant management processes while maintaining specialist controls",
      "To eliminate the need for internal audits",
      "To focus only on product quality"
    ],
    correctAnswer: "To combine relevant management processes while maintaining specialist controls",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which three management standards are the main focus of the IMS training?",
    options: [
      "ISO 9001, ISO 14001 and ISO 45001",
      "ISO 27001, ISO 22000 and ISO 50001",
      "ISO 31000, ISO 19011 and ISO 17025",
      "ISO 9001, ISO 27001 and ISO 50001"
    ],
    correctAnswer: "ISO 9001, ISO 14001 and ISO 45001",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What does the Plan–Do–Check–Act (PDCA) cycle support?",
    options: [
      "One-time implementation of a management system",
      "Continuous improvement of management system performance",
      "Removal of all operational responsibilities",
      "Replacement of external audits"
    ],
    correctAnswer: "Continuous improvement of management system performance",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should an organisation consider when defining the scope of its IMS?",
    options: [
      "Only its head office",
      "Only activities that have no environmental impact",
      "Sites, activities, organisational boundaries and relevant interfaces",
      "Only departments involved in quality inspection"
    ],
    correctAnswer: "Sites, activities, organisational boundaries and relevant interfaces",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which of the following is an example of an external issue that may affect an organisation's IMS?",
    options: [
      "Employee skills",
      "Age of internal machinery",
      "Management priorities",
      "Changes in legislation and customer requirements"
    ],
    correctAnswer: "Changes in legislation and customer requirements",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is the main purpose of an ISO 9001 Quality Management System (QMS)?",
    options: [
      "To control only workplace hazards",
      "To consistently provide products and services that meet applicable requirements",
      "To eliminate all suppliers",
      "To manage only environmental emissions"
    ],
    correctAnswer: "To consistently provide products and services that meet applicable requirements",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should an organisation verify during customer order review?",
    options: [
      "Only the customer's payment history",
      "Only the delivery vehicle availability",
      "Customer requirements, specifications and the organisation's ability to meet them",
      "Only the number of employees in production"
    ],
    correctAnswer: "Customer requirements, specifications and the organisation's ability to meet them",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why is design and change control important in a quality management system?",
    options: [
      "It ensures approved changes are reviewed, validated and communicated",
      "It allows employees to use any drawing revision",
      "It removes the need for product inspection",
      "It prevents customers from requesting changes"
    ],
    correctAnswer: "It ensures approved changes are reviewed, validated and communicated",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the main purpose of supplier evaluation and monitoring?",
    options: [
      "To select suppliers based only on the lowest price",
      "To avoid checking incoming materials",
      "To transfer all quality responsibilities to suppliers",
      "To ensure externally provided products and services meet relevant requirements"
    ],
    correctAnswer: "To ensure externally provided products and services meet relevant requirements",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What does product traceability allow an organisation to do?",
    options: [
      "Avoid maintaining inspection records",
      "Connect a product with relevant materials, process records and release decisions",
      "Replace customer specifications",
      "Guarantee that products never become defective"
    ],
    correctAnswer: "Connect a product with relevant materials, process records and release decisions",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is an environmental aspect?",
    options: [
      "An activity or element that can interact with the environment",
      "A financial loss caused by poor production",
      "A worker's personal opinion about safety",
      "A product defect identified during inspection"
    ],
    correctAnswer: "An activity or element that can interact with the environment",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which statement correctly describes an environmental impact?",
    options: [
      "The organisation's annual financial turnover",
      "The number of employees working at a site",
      "A change to the environment resulting from an organisation's activities",
      "The number of internal audits completed"
    ],
    correctAnswer: "A change to the environment resulting from an organisation's activities",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What does life-cycle thinking in environmental management involve?",
    options: [
      "Considering only activities inside the factory",
      "Considering relevant environmental impacts upstream, on-site and downstream",
      "Conducting a formal life-cycle assessment for every product",
      "Ignoring outsourced activities"
    ],
    correctAnswer: "Considering relevant environmental impacts upstream, on-site and downstream",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is an important step in controlling hazardous waste?",
    options: [
      "Mixing all waste streams together",
      "Storing waste without labels",
      "Disposing of waste through any available contractor",
      "Segregating, safely storing and tracking waste to its destination"
    ],
    correctAnswer: "Segregating, safely storing and tracking waste to its destination",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should an organisation verify when evaluating environmental legal compliance?",
    options: [
      "Only whether environmental permits are available",
      "Whether applicable obligations are identified, monitored and evaluated",
      "Only whether employees have received induction",
      "Whether the organisation has an environmental policy displayed"
    ],
    correctAnswer: "Whether applicable obligations are identified, monitored and evaluated",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is the difference between a hazard and a risk?",
    options: [
      "A hazard is a source of potential harm, while risk considers the likelihood and consequences of harm",
      "A hazard and risk always mean exactly the same thing",
      "Risk refers only to financial loss",
      "A hazard exists only after an accident occurs"
    ],
    correctAnswer: "A hazard is a source of potential harm, while risk considers the likelihood and consequences of harm",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which of the following represents the highest level in the hierarchy of controls?",
    options: [
      "Personal protective equipment",
      "Administrative controls",
      "Elimination",
      "Warning signs"
    ],
    correctAnswer: "Elimination",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why is worker consultation important in occupational health and safety management?",
    options: [
      "It removes management accountability",
      "It allows workers to identify hazards and contribute to effective controls",
      "It replaces formal risk assessments",
      "It ensures that every worker makes independent safety rules"
    ],
    correctAnswer: "It allows workers to identify hazards and contribute to effective controls",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should be done before maintenance work involving hazardous energy begins?",
    options: [
      "Press the machine stop button only",
      "Begin work while the machine is running slowly",
      "Ask another worker to monitor the machine",
      "Identify energy sources, isolate them and verify zero energy"
    ],
    correctAnswer: "Identify energy sources, isolate them and verify zero energy",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the correct approach to investigating a workplace near miss?",
    options: [
      "Report it, make the area safe, investigate causes, implement actions and verify effectiveness",
      "Ignore it because no injury occurred",
      "Discipline the nearest worker immediately",
      "Record it only if management requests a report"
    ],
    correctAnswer: "Report it, make the area safe, investigate causes, implement actions and verify effectiveness",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is the main purpose of an integrated management policy?",
    options: [
      "To focus only on financial performance",
      "To replace operational procedures",
      "To communicate commitments and direction for quality, environmental protection and OH&S",
      "To remove the need for employee responsibilities"
    ],
    correctAnswer: "To communicate commitments and direction for quality, environmental protection and OH&S",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What makes a management system objective effective?",
    options: [
      "It is written without assigning responsibility",
      "It has measurable outcomes, an owner, resources and a review method",
      "It is based only on general statements",
      "It is never reviewed after approval"
    ],
    correctAnswer: "It has measurable outcomes, an owner, resources and a review method",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why is training attendance alone insufficient to demonstrate competence?",
    options: [
      "Attendance records are never useful",
      "Competence is determined only by years of service",
      "All employees automatically become competent after induction",
      "Attendance does not necessarily demonstrate the ability to perform work correctly"
    ],
    correctAnswer: "Attendance does not necessarily demonstrate the ability to perform work correctly",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the purpose of controlling documented information?",
    options: [
      "To ensure current information is available and records are properly protected and retained",
      "To prevent employees from accessing procedures",
      "To remove all historical records",
      "To allow different departments to use uncontrolled versions"
    ],
    correctAnswer: "To ensure current information is available and records are properly protected and retained",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should be considered before implementing a significant organisational change?",
    options: [
      "Only the expected increase in production",
      "Only the cost of purchasing new equipment",
      "Potential quality, environmental and OH&S impacts, approvals, training and verification",
      "Only whether the change can be completed quickly"
    ],
    correctAnswer: "Potential quality, environmental and OH&S impacts, approvals, training and verification",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is the primary responsibility of an auditor?",
    options: [
      "To punish employees who make mistakes",
      "To collect objective evidence and evaluate it against agreed audit criteria",
      "To guarantee that the organisation receives certification",
      "To manage the organisation's daily production"
    ],
    correctAnswer: "To collect objective evidence and evaluate it against agreed audit criteria",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is a first-party audit?",
    options: [
      "An audit conducted by a regulator",
      "An audit conducted by a customer on a supplier",
      "An audit conducted by an independent certification body",
      "An audit conducted by an organisation on its own management system"
    ],
    correctAnswer: "An audit conducted by an organisation on its own management system",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is a second-party audit?",
    options: [
      "An audit conducted by a customer or its representative on a supplier",
      "An audit conducted by an organisation on itself",
      "An audit conducted only by government inspectors",
      "An audit conducted by a certification body for accreditation"
    ],
    correctAnswer: "An audit conducted by a customer or its representative on a supplier",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which principle requires an auditor to act honestly and ethically?",
    options: [
      "Confidentiality only",
      "Sampling",
      "Integrity",
      "Commercial awareness"
    ],
    correctAnswer: "Integrity",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why must auditors maintain independence and impartiality?",
    options: [
      "To avoid communicating with the auditee",
      "To prevent personal relationships or interests from influencing audit conclusions",
      "To ensure every audit produces a nonconformity",
      "To allow auditors to make operational decisions"
    ],
    correctAnswer: "To prevent personal relationships or interests from influencing audit conclusions",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is an audit criterion?",
    options: [
      "The auditor's personal opinion",
      "A list of employees to be interviewed",
      "The organisation's financial performance",
      "The requirements used as a reference for evaluating audit evidence"
    ],
    correctAnswer: "The requirements used as a reference for evaluating audit evidence",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which three sources are commonly used to build reliable audit evidence?",
    options: [
      "Interviews, records and observations",
      "Opinions, assumptions and rumours",
      "Emails, photographs and guesses only",
      "Management statements, personal beliefs and estimates"
    ],
    correctAnswer: "Interviews, records and observations",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should an auditor do when evidence from different sources is inconsistent?",
    options: [
      "Ignore the inconsistency",
      "Immediately issue a major nonconformity",
      "Investigate further and obtain additional objective evidence",
      "Accept whichever explanation is given by management"
    ],
    correctAnswer: "Investigate further and obtain additional objective evidence",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why is audit sampling necessary?",
    options: [
      "To avoid collecting objective evidence",
      "Because an audit examines selected evidence and cannot normally inspect every activity or record",
      "To guarantee that all requirements are met",
      "To reduce the need for audit planning"
    ],
    correctAnswer: "Because an audit examines selected evidence and cannot normally inspect every activity or record",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What is the difference between an audit programme and an audit plan?",
    options: [
      "They are identical documents",
      "An audit programme is used only for external audits",
      "An audit plan covers multiple years, while a programme covers one interview",
      "A programme manages multiple audits, while a plan describes a specific audit"
    ],
    correctAnswer: "A programme manages multiple audits, while a plan describes a specific audit",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Which information should be included in an individual audit plan?",
    options: [
      "Objectives, scope, criteria, audit team, locations and timetable",
      "Only the names of senior managers",
      "Only the organisation's annual financial report",
      "Only the final audit findings"
    ],
    correctAnswer: "Objectives, scope, criteria, audit team, locations and timetable",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "How should audit frequency and priorities be determined?",
    options: [
      "By choosing departments randomly",
      "By auditing only departments that request an audit",
      "By considering risk, process importance, changes and previous audit results",
      "By auditing every department only once every ten years"
    ],
    correctAnswer: "By considering risk, process importance, changes and previous audit results",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why should an audit team include suitable technical expertise?",
    options: [
      "To allow auditors to replace process owners",
      "To ensure relevant quality, environmental and OH&S issues can be evaluated competently",
      "To avoid using audit criteria",
      "To eliminate the need for evidence sampling"
    ],
    correctAnswer: "To ensure relevant quality, environmental and OH&S issues can be evaluated competently",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "Which type of interview question is most suitable for obtaining detailed information?",
    options: [
      "A leading question that suggests the answer",
      "A question that can only be answered yes or no",
      "A question that blames the employee",
      "An open question asking the worker to explain the actual work process"
    ],
    correctAnswer: "An open question asking the worker to explain the actual work process",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should an auditor do when observing a potentially unsafe activity?",
    options: [
      "Observe safely, establish the facts and raise immediate serious concerns through the agreed procedure",
      "Disturb the operation to obtain a better photograph",
      "Ignore the activity until the final report",
      "Immediately blame the nearest worker"
    ],
    correctAnswer: "Observe safely, establish the facts and raise immediate serious concerns through the agreed procedure",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the purpose of forward and backward audit tracing?",
    options: [
      "To check only the organisation's financial records",
      "To avoid examining production activities",
      "To follow a process from its inputs to outputs and trace an item back to its origin",
      "To replace interviews with document reviews"
    ],
    correctAnswer: "To follow a process from its inputs to outputs and trace an item back to its origin",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What should an auditor consider before conducting a remote audit?",
    options: [
      "That remote audits are always equivalent to physical site visits",
      "Connectivity, access, identity, confidentiality and whether remote evidence is sufficient",
      "That physical observations are never required",
      "That all employees must use personal devices"
    ],
    correctAnswer: "Connectivity, access, identity, confidentiality and whether remote evidence is sufficient",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "What are the essential elements of a well-written nonconformity?",
    options: [
      "The employee's name and personal opinion",
      "A recommended consultancy solution",
      "A general statement that the system is poor",
      "The applicable criterion, objective evidence and the specific gap"
    ],
    correctAnswer: "The applicable criterion, objective evidence and the specific gap",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the difference between a nonconformity and an opportunity for improvement?",
    options: [
      "A nonconformity is a failure to meet a requirement, while an opportunity is a possible improvement without a proven failure",
      "An opportunity for improvement is always a major nonconformity",
      "Both terms always have the same meaning",
      "A nonconformity is only a suggestion from an auditor"
    ],
    correctAnswer: "A nonconformity is a failure to meet a requirement, while an opportunity is a possible improvement without a proven failure",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the difference between correction and corrective action?",
    options: [
      "Correction and corrective action are always identical",
      "Correction prevents all future incidents, while corrective action fixes only the current issue",
      "Correction fixes the current problem, while corrective action addresses its underlying cause",
      "Corrective action is only a verbal warning"
    ],
    correctAnswer: "Correction fixes the current problem, while corrective action addresses its underlying cause",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the main purpose of the Five Whys technique?",
    options: [
      "To assign blame to an individual",
      "To explore possible underlying causes of a problem through repeated questioning",
      "To determine the financial value of an incident",
      "To replace all audit evidence"
    ],
    correctAnswer: "To explore possible underlying causes of a problem through repeated questioning",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "When should an auditor consider closing a corrective-action finding?",
    options: [
      "As soon as the action plan is submitted",
      "As soon as the responsible manager signs the form",
      "When the original problem is temporarily hidden",
      "After verifying implementation and checking that the action is effective"
    ],
    correctAnswer: "After verifying implementation and checking that the action is effective",
    marks: 2,
  },

  {
    type: "mcq",
    prompt: "In the Riverbend case study, why should a new cleaning chemical be reviewed across all three IMS disciplines?",
    options: [
      "Because it may affect product quality, environmental impacts and worker health and safety",
      "Because only the purchasing department is responsible for chemical changes",
      "Because chemical changes never affect worker safety",
      "Because environmental review is unnecessary after a product test"
    ],
    correctAnswer: "Because it may affect product quality, environmental impacts and worker health and safety",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "In the Riverbend spill-kit case, what would provide stronger evidence of corrective-action effectiveness?",
    options: [
      "A single photograph of a refilled spill kit",
      "A signed action plan without further checks",
      "Repeated checks over time and at other relevant locations to confirm the weakness is controlled",
      "A verbal statement from the production manager"
    ],
    correctAnswer: "Repeated checks over time and at other relevant locations to confirm the weakness is controlled",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "Why should an auditor examine night-shift activities when relevant?",
    options: [
      "Night shifts are automatically non-compliant",
      "Working conditions, supervision, document access and practices may differ from day shifts",
      "Night-shift workers do not need training",
      "Audit sampling must always exclude night shifts"
    ],
    correctAnswer: "Working conditions, supervision, document access and practices may differ from day shifts",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the main purpose of the audit closing meeting?",
    options: [
      "To negotiate away all nonconformities",
      "To announce a guaranteed certification result",
      "To assign personal blame for every finding",
      "To communicate conclusions, findings, limitations and follow-up arrangements"
    ],
    correctAnswer: "To communicate conclusions, findings, limitations and follow-up arrangements",
    marks: 2,
  },
  {
    type: "mcq",
    prompt: "What is the difference between a lead auditor training certificate and authority to conduct accredited certification audits?",
    options: [
      "Training completion alone does not grant certification-body authorisation; applicable competence and certification-body processes are required",
      "Every course completion certificate automatically authorises accredited certification decisions",
      "A lead auditor can issue ISO certificates independently",
      "Accreditation requirements apply only to internal auditors"
    ],
    correctAnswer: "Training completion alone does not grant certification-body authorisation; applicable competence and certification-body processes are required",
    marks: 2,
  }
];

// ================= QUIZ ID =================

// Existing quiz where questions should be inserted
const QUIZ_ID = "6b055fb2461fbaaed9f63fd1";

// ================= SEED FUNCTION =================

const importQuestions = async () => {
  try {
    // Connect DB
    await connectDB();

    // Insert all questions
    const insertedQuestions = await Question.insertMany(questions);

    // Extract all inserted question IDs
    const questionIds = insertedQuestions.map((question) => question._id);

    // Calculate total marks
    const totalMarks = insertedQuestions.reduce(
      (sum, question) => sum + (question.marks || 0),
      0,
    );

    // Update Quiz document
    const updatedQuiz = await Quiz.findByIdAndUpdate(
      QUIZ_ID,
      {
        $push: {
          questions: { $each: questionIds },
        },
        $set: {
          totalMarks,
        },
      },
      { new: true },
    );

    console.log(
      `✅ ${insertedQuestions.length} questions inserted successfully`,
    );

    console.log(`✅ Quiz updated with ${questionIds.length} question IDs`);

    console.log("✅ Updated Quiz:", updatedQuiz._id);

    process.exit();
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    process.exit(1);
  }
};

importQuestions();
