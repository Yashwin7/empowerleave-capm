using { empowerleave.db as db } from '../db/schema';

service LeaveService {

    @readonly
    entity Employees as projection on db.Employee;

    @readonly
    entity LeaveTypes as projection on db.LeaveType;

    entity LeaveRequests as projection on db.LeaveRequest;
}

extend entity LeaveService.LeaveRequests with actions {
    action approve();
    action rejectRequest(comment : String);
}