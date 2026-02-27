namespace empowerleave.db;

type Status : String enum {
    Pending;
    Approved;
    Rejected;
};

entity LeaveType {
    key ID        : UUID;
    name          : String(50);
    defaultDays   : Integer;
}

@assert.unique: ['email']
entity Employee {
    key ID    : UUID;
    name      : String(100);
    email     : String(100);
    balances : Composition of many EmployeeLeaveBalance on balances.employee = $self;
}

@assert.unique: ['employee', 'leaveType']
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
}