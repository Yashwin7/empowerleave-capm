using { empowerleave.db as db } from '../db/schema';

service LeaveService {

    @requires: ['Employee', 'Manager', 'HR_Admin']
    entity LeaveRequests as projection on db.LeaveRequest;

    @requires: 'HR_Admin'
    entity LeaveTypes as projection on db.LeaveType;

    @readonly
    entity Employees as projection on db.Employee;
}

extend entity LeaveService.LeaveRequests with actions {

    @requires: 'Manager'
    action approve();

    @requires: 'Manager'
    action rejectRequest(comment : String);

    @requires: 'Employee'
    action cancel();
}