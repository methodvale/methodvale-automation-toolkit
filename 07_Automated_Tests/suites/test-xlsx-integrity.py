#!/usr/bin/env python3
"""
Programmatically verifies structural & schema integrity of all 5 Methodvale .xlsx
Google Sheets templates against the exact headers expected by P01–P05 .gs code.
"""
import json
import os
import sys
import openpyxl

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))

SPECS = [
    (
        "P01",
        "01_Lead_Capture_Automation/templates/P01_Lead_Capture_Template.xlsx",
        {
            "Lead Tracker": ["LeadID", "TenantID", "ReceivedAt", "FullName", "Email", "Phone", "Company", "Service", "Message", "Source", "ConsentStatus", "Status", "NotificationStatus", "Notes"],
            "Error Queue": ["ErrorID", "Timestamp", "TenantID", "SubmissionID", "ErrorCode", "Reason", "Recovered", "RecoveredAt"],
            "Idempotency Ledger": ["TenantID", "RecordID", "ContentHash", "Status", "ClaimedAt", "CompletedAt", "NotificationStatus", "AttemptCount", "Notes"],
            "Audit Log": ["Timestamp", "TenantID", "Env", "Level", "Component", "EventCode", "DetailsJSON"],
        },
        True,
    ),
    (
        "P02",
        "02_Mini_CRM/templates/P02_Mini_CRM_Template.xlsx",
        {
            "CRM Leads": ["LeadID", "TenantID", "CreatedAt", "UpdatedAt", "ContactName", "Email", "Company", "Stage", "Owner", "EstimatedValue", "Currency", "NextFollowUpDate", "DuplicateFlag", "Notes"],
            "Contacts": ["ContactID", "TenantID", "Name", "Email", "Phone", "Company", "Role", "CreatedAt"],
            "Activity History": ["ActivityID", "Timestamp", "TenantID", "LeadID", "Actor", "Type", "Summary"],
        },
        True,
    ),
    (
        "P03",
        "03_Business_Reporting/templates/P03_Business_Reporting_Template.xlsx",
        {
            "Metrics Input": ["RecordID", "TenantID", "Date", "Category", "MetricType", "Amount", "Currency", "Status"],
            "Generated Reports": ["ReportID", "TenantID", "PeriodLabel", "StartDate", "EndDate", "RevenueTotal", "ExpenseTotal", "NetMargin", "RecordCount", "AnomalyCount", "GeneratedAt"],
        },
        True,
    ),
    (
        "P04",
        "04_Customer_Onboarding/templates/P04_Customer_Onboarding_Template.xlsx",
        {
            "Onboarding Projects": ["ProjectID", "TenantID", "CreatedAt", "ClientName", "ContactEmail", "PackageTier", "ProjectOwner", "Status", "CompletionPct"],
            "Onboarding Tasks": ["TaskID", "TenantID", "ProjectID", "TaskTitle", "Assignee", "DueDays", "Status", "CompletedAt"],
            "Document Collection": ["DocID", "TenantID", "ProjectID", "DocumentName", "Required", "Status", "ReceivedAt"],
        },
        False,
    ),
    (
        "P05",
        "05_Follow_Up_Management/templates/P05_Follow_Up_Template.xlsx",
        {
            "Follow-Up Queue": ["FollowUpID", "TenantID", "LeadID", "ContactEmail", "PriorityScore", "ScheduledDate", "DraftSubject", "DraftBody", "ApprovalStatus", "ApprovedBy", "SendStatus", "ResponseStatus", "CreatedAt"],
            "Suppression List": ["Email", "TenantID", "Reason", "SuppressedAt"],
        },
        False,
    ),
]

results = []
for code, rel_path, expected_tabs, expect_dv in SPECS:
    full_path = os.path.join(ROOT, rel_path)
    errors = []
    if not os.path.exists(full_path):
        errors.append("File missing")
    else:
        wb = openpyxl.load_workbook(full_path, data_only=False)
        if "Read Me" not in wb.sheetnames:
            errors.append("Missing Read Me tab")
        for tab, expected_headers in expected_tabs.items():
            if tab not in wb.sheetnames:
                errors.append(f"Missing tab: {tab}")
                continue
            ws = wb[tab]
            actual_headers = [ws.cell(1, c).value for c in range(1, len(expected_headers) + 1)]
            if actual_headers != expected_headers:
                errors.append(f"Header mismatch on {tab}: {actual_headers} != {expected_headers}")
            if ws.freeze_panes != "A2":
                errors.append(f"Header row not frozen on {tab}")
        if expect_dv:
            first_tab = list(expected_tabs.keys())[0]
            if len(wb[first_tab].data_validations.dataValidation) == 0:
                errors.append(f"Missing data validation on {first_tab}")
    results.append({
        "suite": "XLSX_Template_Integrity",
        "name": f"XLSX-{code}: Exact tabs, 1-to-1 header parity, frozen panes & validations",
        "type": "LOCAL",
        "status": "PASS" if not errors else "FAIL",
        "error": "; ".join(errors) if errors else None,
    })

out = {
    "suite": "XLSX_Template_Integrity",
    "total": len(results),
    "pass": sum(1 for r in results if r["status"] == "PASS"),
    "fail": sum(1 for r in results if r["status"] == "FAIL"),
    "results": results,
}
print(json.dumps(out))
sys.exit(1 if out["fail"] > 0 else 0)
