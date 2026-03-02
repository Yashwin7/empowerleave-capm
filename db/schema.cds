namespace empowerleave.db;

type Status : String enum {
    Pending;
    Approved;
    Rejected;
    Cancelled;
};

entity LeaveType {
    key ID        : UUID;
    name          : String(50);
    defaultDays   : Integer;
}


entity Employee {
    key ID    : UUID;
    name      : String(100);
    email     : String(100);

    manager   : Association to Employee;

    balances  : Composition of many EmployeeLeaveBalance
                on balances.employee = $self;
}

entity EmployeeLeaveBalance {
    key ID           : UUID;
    employee         : Association to Employee;
    leaveType        : Association to LeaveType;
    remainingDays    : Integer;
}

entity LeaveRequest {
    key ID        : UUID;

    employee      : Association to Employee;
    leaveType     : Association to LeaveType;

    startDate     : Date;
    endDate       : Date;
    reason        : String(255);

    status        : Status default 'Pending';
    managerComment : String(255);

    attachment       : LargeBinary;
    attachmentName   : String(255);
    attachmentType   : String(100);
}